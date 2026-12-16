import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { agentActivityLimits, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentWork } from '@yokai/workbench-contract';

const { label, workText } = agentActivityLimits;
const id = z.string().min(1).max(512);

/** The `x.ai` notifications about work that runs beside the reply. */
const update = z.discriminatedUnion('sessionUpdate', [
  z.object({ sessionUpdate: z.literal('subagent_spawned'), subagent_id: id, subagent_type: z.string(), description: z.string() }),
  z.object({ sessionUpdate: z.literal('subagent_progress'), subagent_id: id, tool_call_count: z.number().int().nonnegative() }),
  z.object({ sessionUpdate: z.literal('subagent_finished'), subagent_id: id, status: z.string(), output: z.string().nullish(), error: z.string().nullish() }),
  z.object({ sessionUpdate: z.literal('task_backgrounded'), task_id: id, command: z.string(), description: z.string().nullish() }),
  z.object({ sessionUpdate: z.literal('task_completed'), task_snapshot: z.object({
    task_id: id, output: z.string().nullish(), exit_code: z.number().int().nullish(), explicitly_killed: z.boolean().nullish(),
  }) }),
]);

const tail = (text: string) => text.length > workText ? '…' + text.slice(1 - workText) : text;
const live = (row: AgentWork) => row.status === 'running' || row.status === 'stopping';

interface Item { remote: string; row: AgentWork }

/** Subagents and background commands of one session. */
export class GrokWork {
  private items: Item[] = [];
  private listener?: (rows: AgentWork[]) => void;

  watch(listener: (rows: AgentWork[]) => void) {
    this.listener = listener;
  }

  private publish() {
    this.listener?.(this.items.map(({ row }) => row));
  }

  private change(remote: string, patch: Partial<AgentWork>) {
    const item = this.items.find((entry) => entry.remote === remote);
    if (!item) return;
    item.row = { ...item.row, ...patch };
    this.publish();
  }

  private add(remote: string, row: Omit<AgentWork, 'id' | 'status' | 'canStop'>) {
    if (this.items.some((item) => item.remote === remote)) return;
    if (this.items.length >= agentActivityLimits.work) {
      const index = this.items.findIndex((item) => !live(item.row));
      if (index < 0) return;
      this.items.splice(index, 1);
    }
    this.items.push({ remote, row: { ...row, id: randomUUID(), status: 'running', canStop: true } });
    this.publish();
  }

  apply(value: unknown) {
    const event = update.safeParse(value).data;
    if (!event) return;
    if (event.sessionUpdate === 'subagent_spawned') {
      this.add(event.subagent_id, {
        kind: 'subagent', name: event.description.trim().slice(0, label) || 'Subagent',
        owner: event.subagent_type.slice(0, label), task: event.description.slice(0, workText),
      });
    } else if (event.sessionUpdate === 'subagent_progress') {
      this.change(event.subagent_id, { progress: `${event.tool_call_count} tool calls` });
    } else if (event.sessionUpdate === 'subagent_finished') {
      this.change(event.subagent_id, {
        status: event.status === 'completed' ? 'completed' : event.status === 'cancelled' ? 'stopped' : 'failed',
        canStop: false, progress: undefined, output: tail(event.output || event.error || '') || undefined,
      });
    } else if (event.sessionUpdate === 'task_backgrounded') {
      this.add(event.task_id, {
        kind: 'shell', name: event.command.trim().slice(0, label) || 'Shell command', task: event.description?.slice(0, workText),
      });
    } else {
      const { task_id, output, exit_code, explicitly_killed } = event.task_snapshot;
      this.change(task_id, {
        status: explicitly_killed ? 'stopped' : exit_code === 0 ? 'completed' : 'failed',
        canStop: false, output: tail(output ?? '') || undefined,
      });
    }
  }

  async stop(workId: string, request: (kind: AgentWork['kind'], remote: string) => Promise<boolean>) {
    const item = this.items.find(({ row }) => row.id === workId);
    if (!item || !item.row.canStop || !live(item.row)) throw new YokaiError('NOT_FOUND', 'This task cannot be stopped.');
    this.change(item.remote, { status: 'stopping', canStop: false });
    const stopped = await request(item.row.kind, item.remote).catch(() => false);
    if (item.row.status !== 'stopping') return;
    if (!stopped) {
      this.change(item.remote, { status: 'running', canStop: true });
      throw new YokaiError('INTERNAL', `${agentProviderNames.grok} did not confirm the stop request.`);
    }
    this.change(item.remote, { status: 'stopped' });
  }

  disconnect() {
    if (!this.items.some(({ row }) => live(row))) return;
    for (const item of this.items) {
      if (live(item.row)) item.row = { ...item.row, status: 'disconnected', canStop: false };
    }
    this.publish();
  }
}
