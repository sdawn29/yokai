import { randomUUID } from 'node:crypto';
import { agentActivityLimits } from '@yokai/workbench-contract';
import type { AgentWork } from '@yokai/workbench-contract';

export const workTail = (text: string) => text.length > agentActivityLimits.workText ? '…' + text.slice(1 - agentActivityLimits.workText) : text;
export const liveWork = (row: AgentWork) => row.status === 'running' || row.status === 'paused' || row.status === 'stopping';

interface Item { remote: string; row: AgentWork }

/** The rows for work that runs beside a reply, keyed by the agent's own ID for each. */
export class WorkRows {
  protected items: Item[] = [];
  private listener?: (rows: AgentWork[]) => void;

  watch(listener: (rows: AgentWork[]) => void) {
    this.listener = listener;
  }

  private publish() {
    this.listener?.(this.items.map(({ row }) => row));
  }

  protected change(remote: string, patch: Partial<AgentWork>) {
    const item = this.items.find((entry) => entry.remote === remote);
    if (!item) return;
    item.row = { ...item.row, ...patch };
    this.publish();
  }

  /** A full list drops its oldest finished row, or else takes no more. */
  protected add(remote: string, row: Omit<AgentWork, 'id' | 'status'>) {
    if (this.items.some((item) => item.remote === remote)) return;
    if (this.items.length >= agentActivityLimits.work) {
      const index = this.items.findIndex((item) => !liveWork(item.row));
      if (index < 0) return;
      this.items.splice(index, 1);
    }
    this.items.push({ remote, row: { ...row, id: randomUUID(), status: 'running' } });
    this.publish();
  }

  disconnect() {
    if (!this.items.some(({ row }) => liveWork(row))) return;
    for (const item of this.items) {
      if (liveWork(item.row)) item.row = { ...item.row, status: 'disconnected', canStop: false };
    }
    this.publish();
  }
}
