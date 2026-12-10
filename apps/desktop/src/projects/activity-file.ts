import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { activityFileBytes, YokaiError } from '@yokai/workbench-contract';

export function workspacePath(roots: readonly string[], reportedPath: string, allowRoot = false) {
  const workspace = roots[0];
  if (!workspace) throw new YokaiError('FORBIDDEN', 'This thread has no available workspace.');
  const filename = path.resolve(workspace, reportedPath);
  const matching = roots.filter((root) => {
    const relative = path.relative(root, filename);
    return (!relative && allowRoot) || (Boolean(relative) && relative !== '..' &&
      !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
  });
  const root = matching.sort((a, b) => b.length - a.length)[0];
  if (!root) throw new YokaiError('FORBIDDEN', 'This file is outside the thread workspace.');
  return { filename, root };
}

export function workspaceAncestors(roots: readonly string[], filename: string) {
  const { root } = workspacePath(roots, filename);
  const ancestors = [root];
  for (const folder of path.relative(root, filename).split(path.sep).slice(0, -1)) {
    ancestors.push(path.join(ancestors.at(-1)!, folder));
  }
  return ancestors;
}

export async function readActivityFile(roots: readonly string[], reportedPath: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const { filename } = workspacePath(roots, reportedPath);

  const canonical = await realpath(filename).catch(() => undefined);
  if (!canonical) throw new YokaiError('NOT_FOUND', 'This file is unavailable.');
  if (canonical !== filename) throw new YokaiError('FORBIDDEN', 'Files pane previews require a direct workspace path.');
  const expected = await lstat(filename, { bigint: true }).catch(() => undefined);
  if (!expected?.isFile()) throw new YokaiError('INVALID_INPUT', 'Choose a regular file to preview.');
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => undefined);
  if (!file) throw new YokaiError('NOT_FOUND', 'Could not open this file.');
  try {
    const opened = await file.stat({ bigint: true });
    const changed = () => new YokaiError('FORBIDDEN', 'The file changed while opening the preview.');
    if (!opened.isFile() || opened.dev !== expected.dev || opened.ino !== expected.ino ||
      await realpath(filename).catch(() => undefined) !== filename) throw changed();
    if (opened.size > activityFileBytes) throw new YokaiError('INVALID_INPUT', 'File previews are limited to 256 KiB.');

    const bytes = Buffer.alloc(activityFileBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const current = await lstat(filename, { bigint: true }).catch(() => undefined);
    if (length > activityFileBytes || !current?.isFile() || current.dev !== opened.dev || current.ino !== opened.ino ||
      current.size !== opened.size || current.mtimeNs !== opened.mtimeNs ||
      await realpath(filename).catch(() => undefined) !== filename) throw changed();
    signal.throwIfAborted();

    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)).replace(/\r\n?/g, '\n');
      if (text.includes('\0')) throw new Error('Binary file');
      return { path: filename, text };
    } catch {
      throw new YokaiError('INVALID_OUTPUT', 'File previews require UTF-8 text.');
    }
  } finally {
    await file.close();
  }
}
