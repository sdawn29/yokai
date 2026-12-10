import { lstat, opendir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { workspaceDirectoryLimit, YokaiError } from '@yokai/workbench-contract';
import type { WorkspaceEntry } from '@yokai/workbench-contract';
import { workspacePath } from './activity-file';

function entry(filename: string, kind: WorkspaceEntry['kind']): WorkspaceEntry {
  return { path: filename, name: path.basename(filename) || filename, kind };
}

export async function listWorkspaceDirectory(roots: readonly string[], directory: string | undefined,
  include: string | undefined, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!directory) return { entries: roots.map((root) => entry(root, 'directory')), limited: false };

  const { filename } = workspacePath(roots, directory, true);
  if (await realpath(filename).catch(() => undefined) !== filename) {
    throw new YokaiError('FORBIDDEN', 'This folder is unavailable or is a symbolic link.');
  }
  const handle = await opendir(filename).catch(() => undefined);
  if (!handle) throw new YokaiError('NOT_FOUND', 'Could not open this folder.');
  const entries: WorkspaceEntry[] = [];
  let limited = false;
  let scanned = 0;
  for await (const child of handle) {
    signal.throwIfAborted();
    if (++scanned > workspaceDirectoryLimit) {
      limited = true;
      break;
    }
    const childPath = path.join(filename, child.name);
    if (roots.includes(childPath) || childPath.length > 4096) continue;
    if (child.isDirectory()) entries.push(entry(childPath, 'directory'));
    else if (child.isFile()) entries.push(entry(childPath, 'file'));
  }
  if (include && path.resolve(include) === include && path.dirname(include) === filename &&
    !roots.includes(include) && !entries.some((item) => item.path === include)) {
    const stat = await lstat(include).catch(() => undefined);
    if (stat?.isDirectory()) entries.push(entry(include, 'directory'));
    else if (stat?.isFile()) entries.push(entry(include, 'file'));
  }
  if (await realpath(filename).catch(() => undefined) !== filename) {
    throw new YokaiError('FORBIDDEN', 'The folder changed while reading it.');
  }
  signal.throwIfAborted();
  return { entries: entries.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)), limited };
}
