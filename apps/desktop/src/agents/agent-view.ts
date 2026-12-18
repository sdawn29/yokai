import { activityDiffLineLimit, diffLines, textLines, turnPatches } from '@yokai/workbench-contract';
import type { AgentSession, AgentSessionView, AgentSnapshot, AgentToolCall, AgentToolCallView, AgentTurn, AgentTurnView, AgentView } from '@yokai/workbench-contract';

/**
 * Keeps one view for one object. Sessions, turns and calls are immutable, so a view stays the same object for as long
 * as what it shows does, which is how an update tells what changed.
 */
function remembered<From extends object, To>(make: (from: From) => To) {
  const made = new WeakMap<From, To>();
  return (from: From) => {
    let value = made.get(from);
    if (value === undefined) made.set(from, value = make(from));
    return value;
  };
}

/** Tells one body from another. */
function key(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`;
}

const previewLines = (text: string) => textLines(text).slice(0, activityDiffLineLimit);

const callView = remembered<AgentToolCall, AgentToolCallView>(({ input, output, terminalOutput, diffs, ...call }) => {
  // Only what an opened row shows: a file read or edit does not show terminal output.
  const terminal = !call.kind || call.kind === 'execute' ? terminalOutput : undefined;
  const bodies = input || output || terminal || diffs?.length
    ? key(JSON.stringify([input, output, terminal, diffs?.map(({ path, before, after }) => [path, before, after])])) : undefined;
  return {
    ...call,
    ...(bodies && { bodyKey: bodies }),
    ...(diffs && { diffs: diffs.map(({ before, after, ...diff }) => {
      const lines = diff.truncated ? undefined : diffLines(previewLines(before ?? ''), previewLines(after)).lines;
      return {
        ...diff,
        ...(before === null && { created: true as const }),
        ...(lines && { added: lines.filter(({ sign }) => sign === '+').length, removed: lines.filter(({ sign }) => sign === '-').length }),
      };
    }) }),
  };
});

/** A turn is a new object with every chunk of its reply, so its diff is parsed once, not once for each. */
const parsed = new Map<string, Pick<AgentTurnView, 'patches' | 'patchKey' | 'patchesUnavailable'>>();

function patchView(diff: string) {
  let view = parsed.get(diff);
  if (!view) {
    const patches = turnPatches(diff);
    view = patches ? { patches: patches.map(({ path, status, added, removed }) => ({ path, status, added, removed })), patchKey: key(diff) }
      : { patchesUnavailable: true };
    parsed.set(diff, view);
    if (parsed.size > 32) parsed.delete(parsed.keys().next().value!);
  }
  return view;
}

const turnView = remembered<AgentTurn, AgentTurnView>(({ toolCalls, turnDiff, visuals, ...turn }) => ({
  ...turn,
  ...(visuals && { visuals: visuals.map(({ id, title, responseOffset }) => ({ id, title, responseOffset })) }),
  ...(toolCalls && { toolCalls: toolCalls.map(callView) }),
  // Null says an agent's diff was too large to keep; absent says it reported none.
  ...(turnDiff === null ? { patchesUnavailable: true as const } : turnDiff !== undefined && patchView(turnDiff)),
}));

const sessionView = remembered<AgentSession, AgentSessionView>((session) => ({ ...session, turns: session.turns.map(turnView) }));

/** What the window is sent: everything but tool input, output and diff text. */
export function agentView({ sessions, ...state }: AgentSnapshot): AgentView {
  return { ...state, sessions: sessions.map(sessionView) };
}
