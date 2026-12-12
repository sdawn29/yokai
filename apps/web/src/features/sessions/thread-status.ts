import type { AgentSession } from '@yokai/workbench-contract';

export type ThreadStatus = { indicator: 'running' | 'attention' | 'failed'; label: 'Running' | 'Needs you' | 'Failed' };

/** What a thread's latest turn asks of the user, if anything: shown beside its name in the sidebar. */
export function threadStatus(session: Pick<AgentSession, 'turns'>): ThreadStatus | undefined {
  const turn = session.turns.at(-1);
  if (!turn) return undefined;
  if (turn.status === 'running') {
    return turn.approval?.status === 'pending' ? { indicator: 'attention', label: 'Needs you' } : { indicator: 'running', label: 'Running' };
  }
  if (turn.status === 'failed') return { indicator: 'failed', label: 'Failed' };
  return undefined;
}
