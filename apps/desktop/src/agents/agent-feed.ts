import { diffAgentSnapshot } from '@yokai/workbench-contract';
import type { AgentSnapshot, AgentUpdate, AgentView } from '@yokai/workbench-contract';
import { agentView } from './agent-view';

/**
 * Sends the window what changed since the last send, at most once per delay, however fast an agent streams.
 * Flush before answering a request for the whole snapshot, so the next update follows that answer.
 */
export function createAgentFeed(send: (update: AgentUpdate) => void, delayMs: number) {
  let sent: AgentView | undefined;
  let latest: AgentSnapshot | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!latest) return;
    // Built here rather than on every push, so a burst of chunks costs one view.
    const next = agentView(latest);
    latest = undefined;
    const previous = sent ?? { ...next, revision: 0, sessions: [] };
    sent = next;
    send(diffAgentSnapshot(previous, next));
  }

  return {
    push(snapshot: AgentSnapshot) {
      latest = snapshot;
      timer ??= setTimeout(flush, delayMs);
    },
    flush,
  };
}
