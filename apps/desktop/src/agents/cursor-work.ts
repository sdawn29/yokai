import { z } from 'zod';
import type { SessionUpdate } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { agentActivityLimits } from '@yokai/workbench-contract';
import { WorkRows, workTail } from './work-rows';

const { label, workText } = agentActivityLimits;
const id = z.string().min(1).max(512);
const described = z.object({ description: z.string().trim().min(1) });

/** What Cursor sends on the parent session about a subagent. */
export const cursorSubagent = z.object({
  sessionId: id,
  update: z.discriminatedUnion('sessionUpdate', [
    z.object({
      sessionUpdate: z.literal('subagent_spawned'), subagentSessionId: id, name: z.string(), task: z.string(),
      // Names the parent's Task call, which carries a short description of the work.
      _meta: z.object({ cursor: z.object({ toolCallId: z.string() }) }).optional().catch(undefined),
    }),
    z.object({ sessionUpdate: z.literal('subagent_state_update'), subagentSessionId: id, state: z.string() }),
  ]),
});

interface Child { calls: Set<string>; said: string; done: boolean }

/** Cursor's subagents. Each one reports on a session of its own, and none can be stopped alone. */
export class CursorWork extends WorkRows {
  private readonly children = new Map<string, Child>();

  /** Whether this is the session of a subagent that is still running. */
  running(sessionId: string) {
    return this.children.get(sessionId)?.done === false;
  }

  apply({ sessionId, update }: z.infer<typeof cursorSubagent>, toolInput: (toolCallId: string) => unknown) {
    const session = update.subagentSessionId;
    if (update.sessionUpdate === 'subagent_spawned') {
      if (this.children.has(session) || this.children.size >= 256) return;
      const call = update._meta?.cursor.toolCallId;
      const name = described.safeParse(call && toolInput(call)).data?.description ?? (update.task.trim() || update.name);
      // Set only for a subagent that another subagent started.
      const owner = this.items.find((item) => item.remote === sessionId)?.row.name;
      this.children.set(session, { calls: new Set(), said: '', done: false });
      this.add(session, {
        kind: 'subagent', name: name.slice(0, label) || 'Subagent', task: update.task.slice(0, workText), canStop: false,
        ...(owner && { owner }),
      });
      return;
    }
    const child = this.children.get(session);
    if (!child) return;
    child.done = true;
    this.change(session, {
      status: update.state === 'completed' ? 'completed' : update.state === 'cancelled' ? 'stopped'
        : update.state === 'disconnected' ? 'disconnected' : 'failed',
      progress: undefined, output: child.said.trim() ? child.said : undefined,
    });
  }

  /** What a subagent does: its tool calls are counted, and what it says after the last one is its answer. */
  observe(sessionId: string, update: SessionUpdate) {
    const child = this.children.get(sessionId);
    if (!child || child.done) return;
    if (update.sessionUpdate === 'tool_call' && !child.calls.has(update.toolCallId)) {
      child.calls.add(update.toolCallId);
      child.said = '';
      this.change(sessionId, { progress: child.calls.size === 1 ? '1 tool call' : `${child.calls.size} tool calls` });
    } else if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
      child.said = workTail(child.said + update.content.text);
    }
  }

  override disconnect() {
    for (const child of this.children.values()) child.done = true;
    super.disconnect();
  }
}
