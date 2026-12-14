import { opendir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { workspaceSearchLimits } from '@yokai/workbench-contract';
import type { WorkspaceEntry } from '@yokai/workbench-contract';

/** Installed packages, caches and build output. Searching them would bury the files people wrote. */
const skipped = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.next', '.turbo', 'dist', 'build', 'out', 'target', 'coverage']);

/**
 * Files below the roots whose name or path within a root holds `query`, ignoring case. Folders are read
 * breadth first, so a bounded search sees the shallow ones, and links are not followed.
 */
export async function searchWorkspaceFiles(roots: readonly string[], query: string, signal: AbortSignal) {
  const wanted = query.toLowerCase().replaceAll('\\', '/');
  const matches: { entry: WorkspaceEntry; rank: number; relative: string }[] = [];
  const folders = roots.map((root) => ({ folder: root, root }));
  const seen = new Set<string>();
  let scanned = 0;
  let limited = false;
  for (let index = 0; index < folders.length && !limited; index++) {
    signal.throwIfAborted();
    const { folder, root } = folders[index]!;
    if (seen.has(folder) || await realpath(folder).catch(() => undefined) !== folder) continue;
    seen.add(folder);
    const handle = await opendir(folder).catch(() => undefined);
    if (!handle) continue;
    for await (const child of handle) {
      signal.throwIfAborted();
      if (++scanned > workspaceSearchLimits.scanned) {
        limited = true;
        break;
      }
      const filename = path.join(folder, child.name);
      if (filename.length > 4096) continue;
      if (child.isDirectory()) {
        if (!skipped.has(child.name)) folders.push({ folder: filename, root });
        continue;
      }
      if (!child.isFile()) continue;
      const relative = path.relative(root, filename).replaceAll('\\', '/').toLowerCase();
      if (!relative.includes(wanted)) continue;
      const name = child.name.toLowerCase();
      matches.push({ entry: { path: filename, name: child.name, kind: 'file' }, relative,
        rank: name.startsWith(wanted) ? 0 : name.includes(wanted) ? 1 : 2 });
    }
  }
  signal.throwIfAborted();
  matches.sort((a, b) => a.rank - b.rank || a.relative.length - b.relative.length || a.relative.localeCompare(b.relative));
  return {
    entries: matches.slice(0, workspaceSearchLimits.results).map(({ entry }) => entry),
    limited: limited || matches.length > workspaceSearchLimits.results,
  };
}
