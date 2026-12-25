import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Button, Loading, Modal, Notice } from '@yokai/ui';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { useAgentSnapshot } from '../data/agent-queries';
import { useMachineProject } from '../data/machine-queries';
import { useSessionPreview } from '../preview-state';

/** Hands a thread and its uncommitted files to another Mac: to a paired one, or back to this one. */
export function MoveThread({ session, machineId, open }: { session: AgentSessionView; machineId?: string; open: boolean }) {
  const navigate = useNavigate();
  const setMoveRequest = useSessionPreview((state) => state.setMoveRequest);
  const machine = useAgentSnapshot().data?.machines?.find(({ id }) => id === machineId);
  const to = machineId ? machine?.name ?? 'the other Mac' : 'Local';
  const from = session.machine?.name ?? 'Local';
  const connected = machine?.state === 'connected';
  const { found, clone } = useMachineProject(machineId, session.projectId, connected);
  const changes = useQuery({
    queryKey: ['thread-move', session.id], queryFn: () => workbenchClient.agents.previewMove(session.id), retry: false, gcTime: 0,
  });
  const move = useMutation({ mutationFn: workbenchClient.agents.move });
  const ready = machineId ? connected && found.data?.state === 'found' : Boolean(session.projectId) && session.machine?.state === 'connected';
  const close = () => setMoveRequest(undefined);

  async function carryOn() {
    const moved = await move.mutateAsync({ sessionId: session.id, ...(machineId && { machineId }) }).catch(() => undefined);
    if (moved === undefined) return;
    close();
    if (moved && open) await navigate({ to: paths.home, search: { session: moved }, replace: true });
  }

  const count = changes.data?.files;
  return <Modal title={`Continue on ${to}`} open dismissible={!move.isPending} finalFocus="#thread-actions"
    onOpenChange={(next) => { if (!next) close(); }}>
    <div className="mt-3 grid gap-3">
      <p className="text-ui text-muted">
        The conversation and changes move to {to}, including {count ? `${count} uncommitted ${count === 1 ? 'file' : 'files'}` : 'uncommitted and new files'}, on a new branch. Ignored files stay on {from}.
      </p>
      <p className="text-ui text-muted">The thread on {from} becomes read-only. The agent starts a fresh session with the conversation so far.</p>
      {!machineId && !session.projectId && <Notice form="line" tone="caution">Add this thread’s project to this Mac first.</Notice>}
      {connected && found.data?.state === 'unmatched' && <Notice form="line" tone="caution">This project has no Git remote, so {to} cannot be matched to it.</Notice>}
      {connected && found.data?.state === 'missing' && (clone.isPending ? <Loading size="line">{`Cloning the project to ${to}`}</Loading>
        : <div className="flex flex-wrap items-center gap-2">
          <Notice form="line" tone="info">The project is not on {to} yet.</Notice>
          <Button variant="secondary" onClick={() => clone.mutate({ machineId: machineId!, projectId: session.projectId! })}>Clone to {to}</Button>
        </div>)}
      {(move.error ?? clone.error ?? found.error ?? changes.error) && <Notice>{(move.error ?? clone.error ?? found.error ?? changes.error)!.message}</Notice>}
      {move.isPending && <Loading size="line">{`Moving the thread to ${to}`}</Loading>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={move.isPending} onClick={close}>Cancel</Button>
        <Button variant="primary" disabled={!ready || move.isPending || clone.isPending} onClick={() => { void carryOn(); }}>Continue</Button>
      </div>
    </div>
  </Modal>;
}
