import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { agentActivityLimits, YokaiError } from '@yokai/workbench-contract';
import type { AgentWork } from '@yokai/workbench-contract';
const { label, workText } = agentActivityLimits;

export const terminal = z.object({
  processId: z.string().min(1).max(512), itemId: z.string().min(1).max(512), command: z.string(),
});

interface Item {
  parent: string;
  remote: string;
  tool?: string;
  assignment?: AbortController;
  /** The message being written, so the next one starts a new paragraph. */
  said?: string;
  row: AgentWork;
}

function tail(text: string) {
  return text.length > workText ? '…' + text.slice(1 - workText) : text;
}

function live(row: AgentWork) {
  return row.status === 'running' || row.status === 'paused' || row.status === 'stopping';
}

export class CodexWork {
  private items: Item[] = [];
  private listener?: (rows: AgentWork[]) => void;
  private readonly output = new Map<string, string>();
  private readonly names = new Map<string, string>();

  watch(listener: (rows: AgentWork[]) => void) {
    this.listener = listener;
  }

  private publish() {
    this.listener?.(this.items.map(({ row }) => row));
  }

  private change(item: Item, patch: Partial<AgentWork>) {
    item.row = { ...item.row, ...patch };
    this.publish();
  }

  private child(id: string) {
    return this.items.filter((item) => item.row.kind === 'subagent' && item.remote === id).at(-1);
  }

  activeChild(id: string) {
    const child = this.child(id);
    if (!child?.assignment || !live(child.row)) return;
    return { name: child.row.name, signal: child.assignment.signal };
  }

  private add(item: Item) {
    if (this.items.length >= agentActivityLimits.work) {
      const index = this.items.findIndex(({ row }) => !live(row));
      if (index < 0) return;
      this.items.splice(index, 1);
    }
    this.items.push(item);
    this.publish();
  }

  startChild(parent: string, remote: string, name: string, task: string) {
    const child = this.child(remote);
    if (remote === parent || child && child.parent !== parent) return;
    const row: AgentWork = { id: child?.row.id ?? randomUUID(), kind: 'subagent',
      name: name.trim().slice(0, label) || 'Subagent', task: task.slice(0, workText) || undefined,
      status: 'running', canStop: false };
    if (child) {
      child.assignment?.abort();
      child.assignment = new AbortController();
      child.row = row;
      this.publish();
    } else this.add({ parent, remote, row, assignment: new AbortController() });
  }

  /** Codex repeats the announcement of a new subagent, so one already listed is left as it is. */
  announceChild(parent: string, remote: string, name: string) {
    this.nameChild(remote, name);
    if (!this.child(remote)) this.startChild(parent, remote, name, '');
  }

  /** Remembers a subagent that was sent something. It is listed only if it starts working, since a message may just wait for it. */
  nameChild(remote: string, name: string) {
    this.names.set(remote, name);
  }

  /** Each task given to an idle subagent is a row of its own. False for a thread that is not a known subagent. */
  resumeChild(parent: string, remote: string) {
    const child = this.child(remote);
    if (child && live(child.row)) return true;
    const name = this.names.get(remote) ?? child?.row.name;
    if (!name) return false;
    this.add({ parent, remote, assignment: new AbortController(), row: {
      id: randomUUID(), kind: 'subagent', name: name.trim().slice(0, label) || 'Subagent', status: 'running', canStop: false } });
    return true;
  }

  finishChild(remote: string, status: 'completed' | 'failed' | 'interrupted') {
    const child = this.child(remote);
    if (!child) return;
    child.assignment?.abort();
    this.change(child, { status: status === 'interrupted' ? 'stopped' : status, progress: undefined });
  }

  terminals(root: string, parent: string, tasks: z.infer<typeof terminal>[]) {
    const owner = this.child(parent)?.row.name;
    if (parent !== root && !owner) return;
    for (const item of this.items) {
      if (item.parent === parent && item.row.kind === 'shell' && item.row.status === 'running' &&
        !tasks.some((task) => task.processId === item.remote && task.itemId === item.tool)) {
        this.change(item, { status: 'completed', canStop: false });
      }
    }
    for (const { processId: remote, itemId: tool, command } of tasks) {
      if (this.items.some((item) => item.parent === parent && item.remote === remote && item.tool === tool)) continue;
      this.add({ parent, remote, tool, row: {
        id: randomUUID(), kind: 'shell', owner, status: 'running', canStop: true,
        name: command.trim().slice(0, label) || 'Shell command',
        output: this.output.get(JSON.stringify([parent, tool])),
      } });
    }
  }

  message(session: string, id: string, text: string) {
    const child = this.child(session);
    if (!child) return;
    const before = child.row.output ? child.row.output + (child.said === id ? '' : '\n\n') : '';
    child.said = id;
    this.change(child, { output: tail(before + text) });
  }

  progress(session: string, text?: string) {
    const child = this.child(session);
    if (child) this.change(child, { progress: text?.slice(0, label) });
  }

  commandOutput(session: string, tool: string, text: string, replace = false) {
    const key = JSON.stringify([session, tool]);
    const shell = this.items.find((item) => item.parent === session && item.tool === tool);
    const output = tail(replace ? text : (shell?.row.output ?? this.output.get(key) ?? '') + text);
    this.output.set(key, output);
    if (this.output.size > agentActivityLimits.work) this.output.delete(this.output.keys().next().value!);
    if (shell) this.change(shell, { output });
  }

  async stop(id: string, request: (sessionId: string, processId: string) => Promise<unknown>) {
    const item = this.items.find(({ row }) => row.id === id);
    if (!item || item.row.kind !== 'shell' || !item.row.canStop || !live(item.row)) {
      throw new YokaiError('NOT_FOUND', 'This command cannot be stopped.');
    }
    const previous = item.row.status;
    this.change(item, { status: 'stopping', canStop: false });
    try {
      const result = await request(item.parent, item.remote);
      if (!z.object({ terminated: z.literal(true) }).safeParse(result).success) throw new Error();
      this.change(item, { status: 'stopped' });
    } catch {
      if (item.row.status !== 'stopping') return;
      this.change(item, { status: previous, canStop: true });
      throw new YokaiError('INTERNAL', 'Codex did not confirm the stop request.');
    }
  }

  disconnect() {
    this.output.clear();
    if (!this.items.length) return;
    for (const item of this.items) {
      item.assignment?.abort();
      if (live(item.row)) item.row = { ...item.row, status: 'disconnected', canStop: false };
    }
    this.publish();
  }
}
