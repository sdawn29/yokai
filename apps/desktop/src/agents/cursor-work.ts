import { z } from 'zod';
import type { SessionUpdate } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { agentActivityLimits } from '@yokai/workbench-contract';
import type { AgentWorkStep } from '@yokai/workbench-contract';
import { WorkRows, workTail } from './work-rows';

const { label, workText, step: stepText, steps: stepLimit } = agentActivityLimits;
const tail = (text: string) => text.length > stepText ? text.slice(-stepText) : text;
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

interface Child { calls: Set<string>; said: string; done: boolean; steps: AgentWorkStep[]; tools: Map<string, number>; timer?: ReturnType<typeof setTimeout> }

/** How long streamed text waits before the row is published again. */
const publishMs = 200;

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
      this.children.set(session, { calls: new Set(), said: '', done: false, steps: [], tools: new Map() });
      this.add(session, {
        kind: 'subagent', name: name.slice(0, label) || 'Subagent', task: update.task.slice(0, workText), canStop: false,
        steps: [], ...(owner && { owner }),
      });
      return;
    }
    const child = this.children.get(session);
    if (!child) return;
    this.finish(child, update.state === 'completed' ? 'completed' : 'failed');
    this.change(session, {
      steps: child.steps,
      status: update.state === 'completed' ? 'completed' : update.state === 'cancelled' ? 'stopped'
        : update.state === 'disconnected' ? 'disconnected' : 'failed',
      progress: undefined, output: child.said.trim() ? child.said : undefined,
    });
  }

  /** What a subagent does: its tool calls, thoughts and words are its steps, and what it says after the last call is its answer. */
  observe(sessionId: string, update: SessionUpdate) {
    const child = this.children.get(sessionId);
    if (!child || child.done) return;
    if (update.sessionUpdate === 'tool_call' && !child.calls.has(update.toolCallId)) {
      child.calls.add(update.toolCallId);
      child.said = '';
      this.settle(child);
      this.push(child, {
        kind: 'tool', title: update.title.slice(0, label) || 'Tool call', status: update.status === 'completed' ? 'completed' : update.status === 'failed' ? 'failed' : 'running',
        ...(toolKind(update.kind) && { tool: toolKind(update.kind) }),
      });
      child.tools.set(update.toolCallId, child.steps.length - 1);
      this.change(sessionId, { steps: child.steps, progress: child.calls.size === 1 ? '1 tool call' : `${child.calls.size} tool calls` });
    } else if (update.sessionUpdate === 'tool_call_update' && update.status) {
      const index = child.tools.get(update.toolCallId);
      const step = index === undefined ? undefined : child.steps[index];
      if (step?.kind !== 'tool' || update.status === 'pending' || update.status === 'in_progress') return;
      child.steps[index!] = { ...step, status: update.status === 'completed' ? 'completed' : 'failed' };
      this.later(sessionId, child);
    } else if (update.sessionUpdate === 'agent_thought_chunk' && update.content.type === 'text') {
      this.stream(sessionId, child, 'thought', update.content.text);
    } else if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
      child.said = workTail(child.said + update.content.text);
      this.stream(sessionId, child, 'message', update.content.text);
    }
  }

  /** Nothing more comes from this subagent, so none of its steps stays live. */
  private finish(child: Child, status: 'completed' | 'failed') {
    child.done = true;
    clearTimeout(child.timer);
    child.steps = child.steps.map((step) => step.kind === 'thought' ? { kind: 'thought', text: step.text }
      : step.kind === 'tool' && step.status === 'running' ? { ...step, status } : step);
  }

  /** Whatever came before a new step is over: a thought stops being live. */
  private settle(child: Child) {
    const last = child.steps.at(-1);
    if (last?.kind === 'thought' && last.live) child.steps[child.steps.length - 1] = { kind: 'thought', text: last.text };
  }

  /** Steps keep the newest ones; a call's place in the list is kept by its position from the end. */
  private push(child: Child, step: AgentWorkStep) {
    child.steps.push(step);
    if (child.steps.length <= stepLimit) return;
    child.steps.shift();
    for (const [id, index] of child.tools) child.tools.set(id, index - 1);
  }

  private stream(sessionId: string, child: Child, kind: 'thought' | 'message', text: string) {
    const last = child.steps.at(-1);
    if (last?.kind === kind) child.steps[child.steps.length - 1] = kind === 'thought' ? { kind, text: tail(last.text + text), live: true } : { kind, text: tail(last.text + text) };
    else {
      this.settle(child);
      this.push(child, kind === 'thought' ? { kind, text: tail(text), live: true } : { kind, text: tail(text) });
    }
    this.later(sessionId, child);
  }

  /** Streamed text arrives in small pieces, so the row is published at most every 200 ms. */
  private later(sessionId: string, child: Child) {
    if (child.timer) return;
    child.timer = setTimeout(() => {
      child.timer = undefined;
      if (!child.done) this.change(sessionId, { steps: child.steps });
    }, publishMs);
  }

  override disconnect() {
    for (const [session, child] of this.children) {
      if (child.done) continue;
      this.finish(child, 'failed');
      this.change(session, { steps: child.steps });
    }
    super.disconnect();
  }
}

const toolKind = (kind?: string): 'read' | 'edit' | 'execute' | 'search' | undefined =>
  kind === 'read' || kind === 'edit' || kind === 'execute' || kind === 'search' ? kind : undefined;
