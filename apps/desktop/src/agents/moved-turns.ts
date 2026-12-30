/** A conversation small enough to hand to another Mac. */
import { YokaiError } from '@yokai/workbench-contract';
import type { AgentTurn } from '@yokai/workbench-contract';

const maxBytes = 3 * 1024 * 1024;
const fits = (turns: AgentTurn[]) => Buffer.byteLength(JSON.stringify(turns)) <= maxBytes;

/** Pictures of attachments stay behind, and in a long thread so do the tools' input, output and diffs. */
export function movedTurns(turns: AgentTurn[]): AgentTurn[] {
  const bare = turns.map((turn) => ({
    // The copies of its files stay on this Mac.
    ...turn, canSteer: undefined, snapshot: undefined, undone: undefined,
    attachments: turn.attachments?.map(({ kind, name, size, terminal }) => ({ kind, name, size, ...(terminal && { terminal }) })),
  }));
  const sent = fits(bare) ? bare : bare.map((turn) => ({
    ...turn, toolCalls: turn.toolCalls?.map((call) => ({ ...call, input: undefined, output: undefined, terminalOutput: undefined, diffs: undefined })),
  }));
  if (!fits(sent)) throw new YokaiError('INVALID_INPUT', 'This conversation is too long to move.');
  // As JSON carries it, with nothing left set to undefined.
  return JSON.parse(JSON.stringify(sent)) as AgentTurn[];
}
