import type { AgentSessionView, AgentTurnView } from '@yokai/workbench-contract';

export type ThreadState = 'needs' | 'failed' | 'running' | 'unread';
export interface ThreadStatus { state: ThreadState; label: 'Needs you' | 'Failed' | 'Running' | 'Unread' }

/** Most urgent first. */
export const threadStates = ['needs', 'failed', 'running', 'unread'] as const satisfies readonly ThreadState[];
const labels = { needs: 'Needs you', failed: 'Failed', running: 'Running', unread: 'Unread' } as const;

export const isAsking = (turn: AgentTurnView | undefined) =>
  turn?.approval?.status === 'pending' || Boolean(turn?.questions?.some(({ status }) => status === 'pending'));

/** What a thread asks of the user, if anything: shown beside its name in the sidebar. */
export function threadStatus(session: Pick<AgentSessionView, 'turns' | 'unread'>): ThreadStatus | undefined {
  const turn = session.turns.at(-1);
  const state = turn?.status === 'running' ? (isAsking(turn) ? 'needs' : 'running')
    : turn?.status === 'failed' ? 'failed' : session.unread ? 'unread' : undefined;
  return state && { state, label: labels[state] };
}

/** When a thread was last worked on, or nothing for one that has not started. */
export function threadActivity(session: Pick<AgentSessionView, 'turns'>) {
  const turn = session.turns.at(-1);
  return turn?.startedAt === undefined ? undefined : turn.startedAt + (turn.elapsedMs ?? 0);
}

export function threadAge(at: number, now: number) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}
