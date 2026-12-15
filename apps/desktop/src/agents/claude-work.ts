import { randomUUID } from 'node:crypto';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentActivityLimits, YokaiError } from '@yokai/workbench-contract';
import type { AgentWork } from '@yokai/workbench-contract';

const { label, workText, work } = agentActivityLimits;
const statuses = { running: 'running', paused: 'paused', completed: 'completed', failed: 'failed', killed: 'stopped' } as const;

interface Task {
  row: AgentWork;
  /** Only work in the background is shown. A foreground command is part of the turn. */
  listed: boolean;
}

function live(row: AgentWork) {
  return row.status === 'running' || row.status === 'paused' || row.status === 'stopping';
}

/** Claude's background shells and subagents, which outlive the turn that started them. */
export function claudeWork() {
  const tasks = new Map<string, Task>();
  let listener: ((rows: AgentWork[]) => void) | undefined;

  const listed = () => [...tasks.values()].filter((task) => task.listed);
  const publish = () => listener?.(listed().map(({ row }) => row));

  function change(task: Task, patch: Partial<AgentWork>) {
    task.row = { ...task.row, ...patch };
    if (patch.status) task.row.canStop = patch.status === 'running' || patch.status === 'paused';
    if (task.listed) publish();
  }

  function list(task: Task) {
    if (task.listed) return;
    const rows = listed();
    if (rows.length >= work) {
      const finished = [...tasks].find(([, other]) => other.listed && !live(other.row));
      if (!finished) return;
      tasks.delete(finished[0]);
    }
    task.listed = true;
    publish();
  }

  function add(id: string, details: { type?: string; description: string; agent?: string; prompt?: string; parent?: string }) {
    const known = tasks.get(id);
    const subagent = /agent|workflow|teammate/.test(details.type ?? '');
    const owner = details.parent ? tasks.get(details.parent)?.row.name : undefined;
    const task: Task = { listed: known?.listed ?? false, row: {
      id: known?.row.id ?? randomUUID(), kind: subagent ? 'subagent' : 'shell', status: 'running', canStop: true,
      name: ((subagent && details.agent) || details.description).trim().slice(0, label) || (subagent ? 'Subagent' : 'Shell command'),
      task: (details.prompt ?? known?.row.task ?? details.description).slice(0, workText),
      ...(owner && { owner }),
    } };
    tasks.set(id, task);
    // Foreground tasks are kept only in case they move to the background, so the oldest can go.
    if (tasks.size > work * 4) {
      const stale = [...tasks].find(([, other]) => !other.listed);
      if (stale) tasks.delete(stale[0]);
    }
    return task;
  }

  return {
    watch(next: (rows: AgentWork[]) => void) {
      listener = next;
    },
    message(message: SDKMessage) {
      if (message.type !== 'system') return;
      if (message.subtype === 'task_started') {
        if (message.ambient || message.skip_transcript) return;
        const task = add(message.task_id, { type: message.task_type, description: message.description,
          agent: message.subagent_type, prompt: message.prompt, parent: message.parent_task_id });
        if (task.listed) publish();
        else if (message.is_backgrounded) list(task);
      } else if (message.subtype === 'task_updated') {
        const task = tasks.get(message.task_id);
        if (!task) return;
        const { status, is_backgrounded: backgrounded } = message.patch;
        if (backgrounded) list(task);
        if (status && status !== 'pending') change(task, { status: statuses[status] });
      } else if (message.subtype === 'task_progress') {
        const task = tasks.get(message.task_id);
        const progress = (message.summary || message.last_tool_name)?.slice(0, label);
        if (task && progress && live(task.row)) change(task, { progress });
      } else if (message.subtype === 'task_notification') {
        const task = tasks.get(message.task_id);
        if (!task) return;
        change(task, { status: message.status, progress: undefined,
          ...(message.summary && { output: message.summary.slice(0, workText) }) });
        if (!task.listed) tasks.delete(message.task_id);
      } else if (message.subtype === 'background_tasks_changed') {
        // The whole set of live background tasks, so anything listed and missing has ended.
        const running = new Set(message.tasks.map(({ task_id: id }) => id));
        for (const [id, task] of tasks) {
          if (task.listed && live(task.row) && !running.has(id)) {
            change(task, { status: task.row.status === 'stopping' ? 'stopped' : 'completed', progress: undefined });
          }
        }
        for (const next of message.tasks) {
          if (next.ambient) continue;
          list(tasks.get(next.task_id) ?? add(next.task_id, { type: next.task_type, description: next.description,
            agent: next.subagent_type, parent: next.parent_task_id }));
        }
      }
    },
    /** The row stays `stopping` until Claude reports how the task ended. */
    async stop(workId: string, request: (taskId: string) => Promise<unknown>) {
      const [taskId, task] = [...tasks].find(([, { row }]) => row.id === workId) ?? [];
      if (!taskId || !task?.row.canStop) throw new YokaiError('NOT_FOUND', 'This task can no longer be stopped.');
      const previous = task.row.status;
      change(task, { status: 'stopping' });
      try {
        await request(taskId);
      } catch {
        if (task.row.status !== 'stopping') return;
        change(task, { status: previous });
        throw new YokaiError('INTERNAL', 'Claude did not confirm the stop request.');
      }
    },
    disconnect() {
      let changed = false;
      for (const [id, task] of tasks) {
        if (!task.listed) tasks.delete(id);
        else if (live(task.row)) {
          task.row = { ...task.row, status: 'disconnected', canStop: false };
          changed = true;
        }
      }
      if (changed) publish();
    },
  };
}
