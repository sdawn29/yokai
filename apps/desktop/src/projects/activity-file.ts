import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { activityFileBytes, turnImageBytes, YokaiError } from '@yokai/workbench-contract';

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

/** Reads one regular file under `roots` by its direct path, refusing links and files that change while being read. */
async function readWithin(roots: readonly string[], reportedPath: string, limit: number, tooLarge: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const { filename } = workspacePath(roots, reportedPath);
  const canonical = await realpath(filename).catch(() => undefined);
  if (!canonical) throw new YokaiError('NOT_FOUND', 'This file is unavailable.');
  if (canonical !== filename) throw new YokaiError('FORBIDDEN', 'Previews require a direct path.');
  const expected = await lstat(filename, { bigint: true }).catch(() => undefined);
  if (!expected?.isFile()) throw new YokaiError('INVALID_INPUT', 'Choose a regular file to preview.');
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => undefined);
  if (!file) throw new YokaiError('NOT_FOUND', 'Could not open this file.');
  try {
    const opened = await file.stat({ bigint: true });
    const changed = () => new YokaiError('FORBIDDEN', 'The file changed while opening the preview.');
    if (!opened.isFile() || opened.dev !== expected.dev || opened.ino !== expected.ino ||
      await realpath(filename).catch(() => undefined) !== filename) throw changed();
    if (opened.size > limit) throw new YokaiError('INVALID_INPUT', tooLarge);

    const bytes = Buffer.alloc(Number(opened.size) + 1);
    let length = 0;
    while (length < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const current = await lstat(filename, { bigint: true }).catch(() => undefined);
    if (length > limit || !current?.isFile() || current.dev !== opened.dev || current.ino !== opened.ino ||
      current.size !== opened.size || current.mtimeNs !== opened.mtimeNs ||
      await realpath(filename).catch(() => undefined) !== filename) throw changed();
    signal.throwIfAborted();

    return { filename, bytes: bytes.subarray(0, length) };
  } finally {
    await file.close();
  }
}

export async function readActivityFile(roots: readonly string[], reportedPath: string, signal: AbortSignal) {
  const { filename, bytes } = await readWithin(roots, reportedPath, activityFileBytes, 'File previews are limited to 256 KiB.', signal);
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
    if (text.includes('\0')) throw new Error('Binary file');
    return { path: filename, text };
  } catch {
    throw new YokaiError('INVALID_OUTPUT', 'File previews require UTF-8 text.');
  }
}

/** The type a picture's first bytes give it. A file's name is not trusted to say. */
export function imageType(bytes: Buffer) {
  const starts = (at: number, ...expected: number[]) => expected.every((byte, index) => bytes[at + index] === byte);
  if (starts(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return undefined;
}

/** A picture under `roots` as a `data:` URL, which is all the workbench page may load. */
export async function readImageFile(roots: readonly string[], reportedPath: string, signal: AbortSignal) {
  const { bytes } = await readWithin(roots, reportedPath, turnImageBytes, 'Pictures over 8 MiB are not shown.', signal);
  const type = imageType(bytes);
  if (!type) throw new YokaiError('INVALID_OUTPUT', 'This file is not a picture Yokai can show.');
  return { dataUrl: `data:${type};base64,${bytes.toString('base64')}` };
}
