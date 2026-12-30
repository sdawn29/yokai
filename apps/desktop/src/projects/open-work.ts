/** What is not committed in a project, counted for the page of a new thread. */
import type { OpenWork } from '@yokai/workbench-contract';
import { lineChanges, textLines } from '../agents/line-diff';
import { readWorkspaceChanges } from './workspace-changes';

export async function countChanges(roots: readonly string[], signal: AbortSignal): Promise<OpenWork['changes']> {
  const { files, limited } = await readWorkspaceChanges(roots, signal);
  if (!files.length) return undefined;
  let added = 0, removed = 0;
  for (const { before, after } of files) {
    for (const change of lineChanges(textLines(before ?? null), textLines(after ?? null))) {
      added += change.added;
      removed += change.removed;
    }
  }
  return { files: files.length, added, removed, ...((limited || files.some(({ skipped }) => skipped)) && { partial: true as const }) };
}
