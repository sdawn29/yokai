import { agentActivityLimits } from '@yokai/workbench-contract';
import type { AgentAnswer, AgentQuestion, AgentToolCall, AgentTurn } from '@yokai/workbench-contract';
import type { TurnContext } from './adapter';
import { describeCall } from './tool-about';

/** How what an agent reports is added to its turn. Nothing here holds state. */

function activityPosition(turn: AgentTurn) {
  return { responseOffset: turn.response.length, precedingPages: turn.visuals?.length ?? 0 };
}

export function settleTools(calls: AgentToolCall[] | undefined): AgentToolCall[] | undefined {
  return calls?.map((call) => call.status === 'pending' || call.status === 'in_progress'
    ? { ...call, status: 'unconfirmed' } : call);
}

export const answersFit = (questions: AgentQuestion[], answers: AgentAnswer[]) => answers.length === questions.length &&
  questions.every(({ options, multiple, required, otherKey }, index) => {
    const { picks, text } = answers[index]!;
    return (multiple || picks.length <= 1) && picks.every((pick) => options?.some(({ value }) => value === pick)) &&
      (!required || picks.length > 0 || Boolean((!options || otherKey) && text?.trim()));
  });

export function withThought(turn: AgentTurn, chunk: string): AgentTurn {
  const thoughts = turn.thoughts ?? [];
  const after = turn.toolCalls?.at(-1)?.id;
  const last = thoughts.at(-1);
  const position = activityPosition(turn);
  const open = last && last.after === after && last.responseOffset === position.responseOffset &&
    last.precedingPages === position.precedingPages ? last : undefined;
  const text = ((open?.text ?? '') + chunk).slice(0, agentActivityLimits.thought);
  if (!text.trim() || text === open?.text) return turn;
  return { ...turn, thoughts: [...(open ? thoughts.slice(0, -1) : thoughts), { text, after, ...position }].slice(-agentActivityLimits.thoughts) };
}

export function withTool(turn: AgentTurn, update: Parameters<NonNullable<TurnContext['emitTool']>>[0], roots: readonly string[]): AgentTurn {
  const calls = turn.toolCalls ?? [];
  const existing = calls.find(({ id }) => id === update.id);
  if (existing) {
    const { title = existing.title, name = existing.name, kind = existing.kind,
      status = existing.status, input = existing.input, output = existing.output,
      paths = existing.paths, command = existing.command, terminalOutput = existing.terminalOutput,
      about = existing.about, result = existing.result } = update;
    const diffs = update.diffs?.map((diff) => {
      const previous = existing.diffs?.find(({ path }) => path === diff.path);
      return { ...diff, expandedContext: previous?.expandedContext, position: previous?.position };
    }) ?? existing.diffs;
    const updated = describeCall({ ...existing, title, name, kind, status, input, output, paths, diffs, command, terminalOutput, about, result }, roots);
    return { ...turn, toolCalls: calls.map((call) => call === existing ? updated : call) };
  }
  if (!update.title || !update.status) return turn;
  const previous = calls.at(-1);
  const call = describeCall({ ...update, ...activityPosition(turn), title: update.title, status: update.status,
    startsGroup: previous && turn.thoughts?.some(({ after }) => after === previous.id) ? true as const : update.startsGroup }, roots);
  const excess = Math.max(0, calls.length + 1 - agentActivityLimits.tools);
  return { ...turn, toolCalls: [...calls, call].slice(excess),
    ...(excess && { droppedToolCalls: (turn.droppedToolCalls ?? 0) + excess }) };
}
