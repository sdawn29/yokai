import { useEffect, useId, useRef, useState } from 'react';
import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, Loading, Notice, Segments, StatusLabel, SwitchRow, MergeIcon } from '@yokai/ui';
import { usePreferences } from '../../../../app/preferences';
import { workbenchClient } from '../../../../platform/client';
import { CommitBox, useCommit } from './commit-box';
import type { useGitActions } from './use-git';

const commits = (count: number, kind = 'commit') => `${count} ${kind}${count === 1 ? '' : 's'}`;

export const mergeTitle = ({ ahead, branch }: NonNullable<GitRepository['base']>) => `Merge ${commits(ahead)} into ${branch}`;

/** A thread's own checkout still has something its base lacks. */
export const unfinished = ({ copied, changes, base }: GitRepository) => Boolean(copied && (changes || base?.ahead));

/** Whether the worktree goes once all of it is merged, chosen once for every folder, and its removal. */
export function useRemoveAfterMerge(scope: WorkspaceScope) {
  const { removeMergedWorktree } = usePreferences();
  const [chosen = removeMergedWorktree, setChosen] = useState<boolean>();
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string>();
  async function remove() {
    if (scope.kind !== 'thread') return;
    setError(undefined);
    setRemoving(true);
    try {
      await workbenchClient.agents.removeWorktree(scope.sessionId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The worktree was not removed.');
    } finally {
      setRemoving(false);
    }
  }
  return { chosen, setChosen, removing, error, dismiss: () => setError(undefined), remove };
}

/** One repository's merge into the branch its worktree was made from. What was typed is kept until it is done. */
export function useMerge(scope: WorkspaceScope, repo: GitRepository | undefined, git: ReturnType<typeof useGitActions>, after: ReturnType<typeof useRemoveAfterMerge>, last: boolean) {
  const [open, setOpen] = useState(false);
  const { worktreeMerge } = usePreferences();
  const [squash = worktreeMerge === 'squash', setSquash] = useState<boolean>();
  const commit = useCommit(scope, repo?.folder, git.run);
  const base = repo?.base;
  const one = squash && (base?.ahead ?? 0) > 1;
  async function submit() {
    if (!repo || !base || commit.pending || git.running) return;
    const message = one ? commit.message.trim() || await commit.write() : undefined;
    if (one && !message) return;
    setOpen(false);
    if (!await git.run(repo.folder, { type: 'merge', squash: message })) return;
    commit.setMessage('');
    if (last && after.chosen) await after.remove();
  }
  return { open: open && Boolean(base?.ahead), setOpen, base, squash: one, setSquash, commit, submit, after, last };
}

/** Opens under a heading, where the commit message does, or in a phone's sheet. */
export function MergeBox({ merge, folder, sheet, onCancel }: {
  merge: ReturnType<typeof useMerge>;
  /** One of several, so that each form has its own name. */
  folder?: string;
  sheet?: boolean;
  onCancel(): void;
}) {
  const label = useId();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"], [type="submit"]')?.focus(); }, []);
  const { base, commit, squash, after, last } = merge;
  if (!base) return null;
  const title = mergeTitle(base);
  const size = sheet ? 'min-h-11!' : undefined;
  return <form ref={form} {...(sheet ? { 'aria-label': title } : { 'aria-labelledby': label })} className={sheet ? 'mt-3 grid grid-cols-[minmax(0,1fr)] gap-3' : 'rule-b grid grid-cols-[minmax(0,1fr)] gap-2 bg-sidebar p-3'} onSubmit={(event) => { event.preventDefault(); void merge.submit(); }}
    onKeyDown={(event) => { if (event.key === 'Escape' && !sheet) { event.stopPropagation(); onCancel(); } }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {!sheet && <span id={label} className="font-semibold wrap-anywhere">{title}{folder && <span className="sr-only"> in {folder}</span>}</span>}
      {base.ahead > 1 && <Segments label={`Commits on ${base.branch}`} value={squash ? 'one' : 'all'} onChange={(value) => merge.setSquash(value === 'one')}
        options={[{ value: 'all', label: 'Keep commits' }, { value: 'one', label: 'Squash' }]} />}
    </div>
    {squash && <CommitBox tall={sheet} commit={commit} disabled={false} onWrite={() => void commit.write()} onCommit={() => void merge.submit()} />}
    {base.behind > 0 && <p className="text-xs text-muted wrap-anywhere">{base.branch} has {commits(base.behind, 'new commit')}. {base.behind === 1 ? 'It is' : 'They are'} merged into this worktree first, so any conflict is resolved here.</p>}
    <div className="-mx-3"><SwitchRow label={last ? 'Remove worktree after merging' : 'Remove worktree once every folder is merged'}
      description="The thread stays. Files Git ignores here, such as .env, are deleted." checked={after.chosen} onChange={after.setChosen} /></div>
    <div className="flex justify-end gap-2">
      <Button type="button" className={size} onClick={onCancel}>Cancel</Button>
      <Button type="submit" variant="primary" className={size} disabled={Boolean(commit.pending)}><MergeIcon size={16} />Merge</Button>
    </div>
  </form>;
}

/** How far a worktree is from the branch it was made from. */
export function BaseState({ base, compact }: { base: NonNullable<GitRepository['base']>; /** Only **Merged** where there is little room. */ compact?: boolean }) {
  if (base.merged) return <StatusLabel indicator="on">Merged<span className={compact ? '@max-lg:sr-only' : undefined}> into {base.branch}</span></StatusLabel>;
  return base.ahead ? <span>{base.ahead} ahead of {base.branch}</span> : null;
}

/** What finishing is doing now, or why the worktree is still there. */
export function FinishProgress({ merging, after }: { /** The branch being merged into. */ merging?: string; after: ReturnType<typeof useRemoveAfterMerge> }) {
  if (merging) return <Loading size="line">{`Merging into ${merging}`}</Loading>;
  if (after.removing) return <Loading size="line">Removing worktree</Loading>;
  return after.error ? <Notice title="The worktree was not removed" actions={<Button onClick={after.dismiss}>Dismiss</Button>}>{after.error}</Notice> : null;
}
