import type { AgentTurnView } from './agents';

export type Activity = {
  kind: 'activity';
  key: string;
  calls: NonNullable<AgentTurnView['toolCalls']>;
  thoughts: NonNullable<AgentTurnView['thoughts']>;
};
type ReplyPart = Activity
  | { kind: 'visual'; visual: NonNullable<AgentTurnView['visuals']>[number] }
  | { kind: 'text'; key: string; text: string };

export function replyParts(turn: AgentTurnView): ReplyPart[] {
  const events: { offset: number; order: number; part: ReplyPart }[] = [];
  const groups = new Map<string, Activity>();
  function group({ responseOffset = 0, precedingPages = 0 }: { responseOffset?: number; precedingPages?: number }) {
    const key = `activity-${responseOffset}-${precedingPages}`;
    let activity = groups.get(key);
    if (!activity) {
      activity = { kind: 'activity', key, calls: [], thoughts: [] };
      groups.set(key, activity);
      events.push({ offset: responseOffset, order: precedingPages * 2, part: activity });
    }
    return activity;
  }
  for (const call of turn.toolCalls ?? []) group(call).calls.push(call);
  for (const thought of turn.thoughts ?? []) group(thought).thoughts.push(thought);
  if (!groups.size && (turn.plan?.length || turn.approval || turn.earlierApprovals?.length)) group({});

  // A page sits between activity with the same text offset before and after it.
  turn.visuals?.forEach((visual, index) => events.push({
    offset: visual.responseOffset ?? turn.response.length, order: index * 2 + 1, part: { kind: 'visual', visual },
  }));
  events.sort((a, b) => a.offset - b.offset || a.order - b.order);
  const parts: ReplyPart[] = [];
  let start = 0;
  function appendText(end: number) {
    const text = turn.response.slice(start, end);
    if (text.trim()) parts.push({ kind: 'text', key: start ? `reply-${start}` : 'reply', text });
    start = end;
  }
  for (const { offset, part } of events) {
    appendText(offset);
    const last = parts.at(-1);
    // Calls with nothing but space between them are one run of work.
    if (part.kind === 'activity' && last?.kind === 'activity') {
      last.calls.push(...part.calls);
      last.thoughts.push(...part.thoughts);
    } else parts.push(part);
  }
  appendText(turn.response.length);
  return parts;
}
