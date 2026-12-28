import { isExternalAgent } from '@yokai/workbench-contract';
import type { AgentSessionView, ViewMachine } from '@yokai/workbench-contract';

/** Where a thread can carry on: back to this Mac, or to a connected paired one. */
export function movesTo(session: AgentSessionView, machines: ViewMachine[] | undefined): { machineId?: string; name: string }[] {
  if (!isExternalAgent(session.provider) || !session.turns.length || session.movedTo || session.worktree?.removed) return [];
  if (session.machine) return session.machine.state === 'connected' ? [{ name: 'Local' }] : [];
  if (!session.projectId) return [];
  return (machines ?? []).flatMap(({ id, name, state }) => state === 'connected' ? [{ machineId: id, name }] : []);
}
