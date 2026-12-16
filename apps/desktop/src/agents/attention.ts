import type { AgentSession } from '@yokai/workbench-contract';

export interface Notice { title: string; kind: 'done' | 'failed' | 'ask' }

function waiting(session: AgentSession) {
  const turn = session.turns.at(-1);
  if (turn?.status !== 'running') return undefined;
  return turn.approval?.status === 'pending' ? turn.approval.id : turn.questions?.find(({ status }) => status === 'pending')?.id;
}

export const running = (sessions: readonly AgentSession[]) => sessions.filter(({ turns }) => turns.at(-1)?.status === 'running').length;
export const needingAnswer = (sessions: readonly AgentSession[]) => sessions.filter((session) => waiting(session)).length;

/** What happened between two snapshots that the person may want to hear about. */
export function notices(previous: readonly AgentSession[], next: readonly AgentSession[]): Notice[] {
  const before = new Map(previous.map((session) => [session.id, session]));
  return next.flatMap((session): Notice[] => {
    const old = before.get(session.id);
    if (!old || old === session) return [];
    const request = waiting(session);
    if (request && request !== waiting(old)) return [{ title: session.title, kind: 'ask' }];
    const turn = session.turns.at(-1);
    const was = old.turns.at(-1);
    if (was?.status !== 'running' || was.id !== turn?.id) return [];
    return turn.status === 'completed' ? [{ title: session.title, kind: 'done' }]
      : turn.status === 'failed' ? [{ title: session.title, kind: 'failed' }] : [];
  });
}
