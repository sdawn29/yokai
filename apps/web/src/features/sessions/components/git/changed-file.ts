import { changedFiles, diffLines, textLines, turnPatches } from '@yokai/workbench-contract';
import type { Actions, AgentTurnView, WorkspaceChange } from '@yokai/workbench-contract';
import { lineLimit } from './file-diff';
import type { ChangedFile } from './types';

type Found = Omit<ChangedFile, 'name' | 'mark'>;

/** Stands for a file's diff, so a read mark lasts until the diff is a different one. */
export function fingerprint({ status, diffs, patch, skipped }: Found) {
  const text = JSON.stringify([status, skipped, patch, diffs.map(({ before, after }) => [before, after])]);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`;
}

/** What the turn's completed edits touched, with each file's edits in the order they happened. */
export function turnFiles(turn: AgentTurnView | undefined, details: Actions['readTurnDetails']['result'] | undefined): Found[] {
  // Without the bodies a file's diff, and so whether it was read, cannot be told.
  if (!details) return [];
  const patches = turnPatches(details.turnDiff);
  const calls = turn?.toolCalls ?? [];
  if (patches) return patches.map((patch) => {
    const edit = calls.find((call) => call.kind === 'edit' && call.status === 'completed' &&
      call.diffs?.some(({ path }) => path === patch.path));
    return { path: patch.path, added: patch.added, removed: patch.removed, toolCallId: edit?.id,
      status: patch.status, patch, diffs: [] };
  });
  const edits = calls.filter((call) => call.kind === 'edit' && call.status === 'completed').flatMap((call) => call.diffs ?? []);
  const texts = details.calls.filter(({ id }) => calls.some((call) => call.id === id && call.kind === 'edit' && call.status === 'completed'))
    .flatMap((call) => call.diffs ?? []);
  return changedFiles(calls).map((file) => {
    const reported = edits.filter(({ path }) => path === file.path);
    const diffs = texts.filter(({ path }) => path === file.path).map((text, index) => ({ ...reported[index], ...text }));
    return { ...file, status: reported[0]?.created ? 'A' : 'M', diffs };
  });
}

/** What Git reports, uncommitted or in a commit, with its lines counted. */
export function gitFiles(files: readonly WorkspaceChange[] | undefined): Found[] {
  return (files ?? []).map(({ path, status, untracked, partlyStaged, before, after, skipped }) => {
    const flags = { path, status, untracked, partlyStaged };
    if (skipped) return { ...flags, skipped, diffs: [] };
    const previous = textLines(before ?? '');
    const current = textLines(after ?? '');
    const truncated = previous.length > lineLimit || current.length > lineLimit;
    const { lines } = diffLines(previous.slice(0, lineLimit), current.slice(0, lineLimit));
    return {
      ...flags, diffs: [{ before, after: after ?? '', truncated }],
      ...(!truncated && { added: lines.filter(({ sign }) => sign === '+').length, removed: lines.filter(({ sign }) => sign === '-').length }),
    };
  });
}
