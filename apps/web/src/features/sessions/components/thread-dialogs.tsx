import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Button, Loading, Modal, TextField, Notice } from '@yokai/ui';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { usePreferences } from '../../../app/preferences';
import { paths } from '../../../config/constants';
import { useDeleteAgentSession, useUpdateAgentSession } from '../data/agent-mutations';
import { useSessionPreview } from '../preview-state';
import { MoveThread } from './move-thread';
import { RemoveWorktree, useThreadWorktree, worktreeBlock, WorktreeFacts } from './worktree-dialogs';
import type { HomeSessionId } from '../session-preview';

/** Renaming and deleting, asked for from a thread's menu or by key. */
export function ThreadDialogs({ sessions, current }: { sessions: AgentSessionView[]; current?: HomeSessionId }) {
  const deleteId = useSessionPreview((state) => state.deleteRequest);
  const renameId = useSessionPreview((state) => state.renameRequest);
  const deleting = sessions.find(({ id }) => id === deleteId);
  const renaming = sessions.find(({ id }) => id === renameId);
  const move = useSessionPreview((state) => state.moveRequest);
  const removeId = useSessionPreview((state) => state.removeRequest);
  const removing = sessions.find(({ id }) => id === removeId);
  const moving = sessions.find(({ id }) => id === move?.sessionId);
  return <>
    {deleting && <DeleteThread key={deleting.id} session={deleting} open={deleting.id === current} />}
    {removing?.worktree && !removing.worktree.removed && <RemoveWorktree key={removing.id} session={removing} />}
    {renaming && <RenameThread key={renaming.id} session={renaming} />}
    {moving && <MoveThread key={moving.id} session={moving} machineId={move?.machineId} open={moving.id === current} />}
  </>;
}

function DeleteThread({ session, open }: { session: AgentSessionView; open: boolean }) {
  const navigate = useNavigate();
  const remove = useDeleteAgentSession();
  const setDeleteRequest = useSessionPreview((state) => state.setDeleteRequest);
  // Files in a worktree go with the thread, so one that has a worktree is always asked about.
  const worktree = session.worktree?.removed ? undefined : session.worktree;
  const confirmDelete = usePreferences().confirmDelete || Boolean(worktree);
  const running = session.turns.at(-1)?.status === 'running';
  const found = useThreadWorktree(session);
  // A checkout with work in it is not removed with the thread.
  const block = found.data && worktreeBlock(found.data.repositories);

  async function deleteThread() {
    try {
      await remove.mutateAsync({ sessionId: session.id });
      setDeleteRequest(undefined);
      if (open) await navigate({ to: paths.home, search: { session: 'new', project: session.projectId }, replace: true });
    } catch {
      // The dialog shows the error.
    }
  }

  // With confirming turned off the request is the answer.
  useEffect(() => {
    if (!confirmDelete && !running && remove.isIdle) void deleteThread();
  });

  return <Modal title="Delete thread?" open={confirmDelete || Boolean(remove.error)} initialFocus="#delete-thread-cancel"
    finalFocus="#thread-actions" dismissible={!remove.isPending} onOpenChange={(next) => { if (!next) setDeleteRequest(undefined); }}>
    <p className="mt-3 text-ui text-muted wrap-anywhere">
      “{session.title}” and its saved messages will be permanently deleted.{worktree ? '' : ' Project files stay on disk.'}
    </p>
    {worktree && <div className="mt-3">
      {found.error ? <Notice title="The worktree could not be read">{found.error.message}</Notice>
        : !found.data ? <Loading size="line">Reading the worktree</Loading>
        : found.data.others ? <p className="text-ui text-muted">Another thread uses its worktree, so the worktree stays.</p>
        : block ? <Notice tone="caution" title={block.title}>The worktree and {worktree.branch} stay on disk.</Notice>
        : <WorktreeFacts repositories={found.data.repositories} />}
    </div>}
    {remove.error && <Notice className="mt-3">{remove.error.message}</Notice>}
    <div className="mt-4 flex justify-end gap-2">
      <Button id="delete-thread-cancel" variant="secondary" disabled={remove.isPending} onClick={() => setDeleteRequest(undefined)}>Cancel</Button>
      <Button variant="danger" disabled={remove.isPending || running || Boolean(worktree && found.isPending)} onClick={() => { void deleteThread(); }}>Delete</Button>
    </div>
  </Modal>;
}

function RenameThread({ session }: { session: AgentSessionView }) {
  const update = useUpdateAgentSession();
  const setRenameRequest = useSessionPreview((state) => state.setRenameRequest);
  const [title, setTitle] = useState(session.title);
  const close = () => setRenameRequest(undefined);

  return <Modal title="Rename thread" open dismissible={!update.isPending} onOpenChange={(next) => { if (!next) close(); }}>
    <form className="mt-3 grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      if (title.trim()) update.mutate({ sessionId: session.id, title: title.trim() }, { onSuccess: close });
    }}>
      <TextField autoFocus label="Title" maxLength={120} value={title} onChange={(event) => setTitle(event.currentTarget.value)}
        error={update.error?.message} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" disabled={update.isPending} onClick={close}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={update.isPending || !title.trim()}>Rename</Button>
      </div>
    </form>
  </Modal>;
}
