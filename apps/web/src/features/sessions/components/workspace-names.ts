import type { WorkspaceEntry } from '@yokai/workbench-contract';

/** A file's path as lists show it: within its folder, and led by the folder's name when there are several. */
export function nameIn(roots: WorkspaceEntry[], path: string) {
  const root = roots.find((entry) => path.startsWith(`${entry.path}/`) || path.startsWith(`${entry.path}\\`));
  if (!root) return path;
  const rest = path.slice(root.path.length + 1).replaceAll('\\', '/');
  return roots.length > 1 ? `${root.name}/${rest}` : rest;
}

export function splitName(name: string) {
  const at = name.lastIndexOf('/') + 1;
  return { folder: name.slice(0, Math.max(0, at - 1)), base: name.slice(at) };
}
