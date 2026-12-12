import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ActionMenu, Button, Modal, EllipsisIcon } from '@yokai/ui';
import type { AgentSession } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useDeleteAgentSession } from '../data/agent-mutations';
import { useSessionPreview } from '../preview-state';

export function ThreadActions({ session }: { session: AgentSession }) {
  const navigate = useNavigate();
  const remove = useDeleteAgentSession();
  const [menuOpen, setOpen] = useState(false);
  const requested = useSessionPreview((state) => state.deleteRequest === session.id);
  const setDeleteRequest = useSessionPreview((state) => state.setDeleteRequest);
  const open = menuOpen || requested;
  const running = session.turns.at(-1)?.status === 'running';
  const cancelId = 'delete-thread-cancel';

  function close() {
    setOpen(false);
    setDeleteRequest(undefined);
    remove.reset();
  }

  async function deleteThread() {
    try {
      await remove.mutateAsync({ sessionId: session.id });
      await navigate({ to: paths.home, search: { session: 'new', project: session.projectId }, replace: true });
    } catch {
      // The dialog renders the error.
    }
  }

  const triggerId = 'thread-actions';

  return <>
    <ActionMenu label="Thread actions" triggerId={triggerId} trigger={<EllipsisIcon size={16} />}
      items={[{ value: 'delete', label: 'Delete thread', danger: true, disabled: running,
        detail: running ? 'Stop the response first' : undefined }]}
      onAction={() => setOpen(true)} />
    <Modal title="Delete thread?" open={open} initialFocus={'#' + cancelId} finalFocus={'#' + triggerId} dismissible={!remove.isPending}
      onOpenChange={(next) => { if (!next) close(); }}>
      <p className="mt-3 text-ui text-muted wrap-anywhere">
        “{session.title}” and its saved messages will be permanently deleted. Project files stay on disk.
      </p>
      {remove.error && <p role="alert" className="mt-2 text-ui">{remove.error.message}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button id={cancelId} variant="secondary" disabled={remove.isPending} onClick={close}>Cancel</Button>
        <Button variant="danger" disabled={remove.isPending || running} onClick={() => { void deleteThread(); }}>Delete</Button>
      </div>
    </Modal>
  </>;
}
