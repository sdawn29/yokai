import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { AgentSessionView, ThreadWorktree } from '@yokai/workbench-contract';
import { BranchIcon, Button, CircleCheckIcon, EmptyState, Loading, Modal, Notice, RetryIcon, TrashIcon, WorktreeIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { useSessionPreview } from '../preview-state';

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** What removing a thread's worktree would delete or leave behind. Read each time it is asked. */
export function useThreadWorktree(session: AgentSessionView) {
  return useQuery({
    queryKey: ['git', 'worktree', session.id],
    queryFn: ({ signal }) => workbenchClient.agents.readWorktree(session.id, { signal }),
    enabled: Boolean(session.worktree && !session.worktree.removed), retry: false, gcTime: 0, staleTime: 0,
  });
}

/** Why a worktree cannot be removed without losing work. */
export function worktreeBlock(repositories: readonly ThreadWorktree[]) {
  const files = repositories.reduce((total, { uncommitted }) => total + uncommitted, 0);
  if (files) return { title: `${files === 1 ? '1 file is' : `${files} files are`} not committed`, way: 'Commit or discard them first.' };
  return repositories.some(({ loose }) => loose) ? { title: 'Its commits are on no branch', way: 'Create a branch for them first.' } : undefined;
}

const Fact = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <li className="flex items-start gap-2 px-3 py-2">
  {icon}<span className="min-w-0 wrap-anywhere">{children}</span></li>;

/** The same facts whether the worktree goes by itself or with its thread. */
export function WorktreeFacts({ repositories }: { repositories: readonly ThreadWorktree[] }) {
  const several = repositories.length > 1;
  return <ul aria-label="What happens to the worktree" className="ui-list m-0 grid max-h-64 list-none overflow-y-auto p-0 text-xs">
    {repositories.map(({ name, branch, made, base, unmerged, ignored, missing }, index) => {
      const place = several && <span className="font-semibold">{name}: </span>;
      return <Fragment key={index}>
        {missing && <Fact icon={<WorktreeIcon className="shrink-0 text-subtle" />}>{place}Its folder is already gone.</Fact>}
        {unmerged ? <Fact icon={<BranchIcon className="shrink-0 text-subtle" />}>{place}{counted(unmerged, 'commit')} {unmerged === 1 ? 'is' : 'are'} not in {base ?? 'the project’s branch'}. {branch ? `${branch} stays` : 'Their branch stays'} in the repository with {unmerged === 1 ? 'it' : 'them'}.</Fact>
          : <Fact icon={<CircleCheckIcon className="shrink-0 text-positive" />}>{place}Every commit is in {base ?? 'the project’s branch'}{made ? `, so ${branch} is deleted too` : ''}.</Fact>}
        {ignored.count > 0 && <Fact icon={<TrashIcon className="shrink-0 text-danger" />}>{place}Files Git ignores are deleted: {ignored.names.map((file, at) =>
          <Fragment key={file}>{at > 0 && ', '}<span className="font-mono">{file}</span></Fragment>)}{ignored.count > ignored.names.length && ` and ${ignored.count - ignored.names.length} more`}</Fact>}
      </Fragment>;
    })}
  </ul>;
}

export function RemoveWorktree({ session }: { session: AgentSessionView }) {
  const close = () => useSessionPreview.getState().setRemoveRequest(undefined);
  const found = useThreadWorktree(session);
  const remove = useMutation({ mutationFn: () => workbenchClient.agents.removeWorktree(session.id), onSuccess: close });
  const running = session.turns.at(-1)?.status === 'running';
  const block = found.data && worktreeBlock(found.data.repositories);
  const others = found.data?.others ?? 0;
  const failure = remove.error ?? found.error;
  return <Modal title="Remove worktree?" open initialFocus="#remove-worktree-cancel" dismissible={!remove.isPending} onOpenChange={(next) => { if (!next) close(); }}>
    <div className="mt-3 grid gap-3">
      <p className="text-ui text-muted">The thread and its messages stay. You can restore the worktree from it later.</p>
      {!found.data ? !found.error && <Loading size="line">Reading the worktree</Loading>
        : block ? <Notice tone="caution" title={block.title}>{block.way}</Notice> : <WorktreeFacts repositories={found.data.repositories} />}
      {others > 0 && <Notice tone="caution" title={`${counted(others, 'other thread')} ${others === 1 ? 'uses' : 'use'} it too`}>{others === 1 ? 'It stops' : 'They stop'} until the worktree is restored.</Notice>}
      {failure && <Notice>{failure.message}</Notice>}
      <div className="flex justify-end gap-2">
        <Button id="remove-worktree-cancel" variant="secondary" disabled={remove.isPending} onClick={close}>Cancel</Button>
        <Button variant="danger" disabled={!found.data || Boolean(block) || running || remove.isPending} onClick={() => remove.mutate()}>Remove</Button>
      </div>
    </div>
  </Modal>;
}

export const useRestoreWorktree = (sessionId: string) => useMutation({
  mutationKey: ['restore-worktree', sessionId], mutationFn: () => workbenchClient.agents.restoreWorktree(sessionId),
});

/** Takes the Changes tab's place while the thread has no checkout. */
export function WorktreeRemoved({ sessionId, worktree }: { sessionId: string; worktree: { branch: string; removed: { base?: string; commits: number } } }) {
  const restore = useRestoreWorktree(sessionId);
  // Kept while it comes back, so its words do not change on the way out.
  const [{ branch, removed }] = useState(worktree);
  return <section aria-label="Changes" className="grid h-full min-h-0 content-center overflow-auto">
    <EmptyState icon={<WorktreeIcon size={16} />} title="Worktree removed"
      description={removed.commits ? `Its ${removed.commits === 1 ? 'commit is' : `${removed.commits} commits are`} on ${branch}.` : `Its commits are in ${removed.base ?? 'the project’s branch'}.`}
      action={<Button variant="secondary" disabled={restore.isPending} onClick={() => restore.mutate()}><RetryIcon size={16} />Restore worktree</Button>} />
    {restore.isPending && <Loading size="line" className="justify-self-center">Restoring worktree</Loading>}
    {restore.error && <Notice className="m-3" title="The worktree was not restored">{restore.error.message}</Notice>}
  </section>;
}
