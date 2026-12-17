import type { WorkspaceChange } from '@yokai/workbench-contract';
import type { TurnPatch } from '../turn-diff';

export type FileDiff = { before?: string | null; after: string; truncated?: boolean; startLine?: number };
export type ChangedFile = {
  path: string;
  /** As shown, under its workspace folder. */
  name: string;
  status: WorkspaceChange['status'];
  diffs: FileDiff[];
  patch?: TurnPatch;
  added?: number;
  removed?: number;
  skipped?: WorkspaceChange['skipped'];
  untracked?: boolean;
  partlyStaged?: boolean;
  /** Set for a file an agent edited: the call that did it, which can read the file. */
  toolCallId?: string;
  /** Stands for the diff, so a viewed mark lasts until the diff is a different one. */
  mark: string;
};

export const statusName = { A: 'added', M: 'modified', D: 'deleted', U: 'conflicted' };
export const statusStyle = { A: 'text-positive', M: 'text-subtle', D: 'text-danger', U: 'text-caution' };
