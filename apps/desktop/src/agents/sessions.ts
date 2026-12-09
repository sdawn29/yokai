import { randomUUID } from 'node:crypto';
import { agentLimits, problem, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentProvider, AgentSession, AgentSnapshot, AgentTurn } from '@yokai/workbench-contract';
import { mockAgentConfig } from '../config/constants';
import type { AgentThread } from './adapter';

type ApprovalDecision = 'approved' | 'denied' | 'expired' | 'cancelled';

interface Run {
  id: string;
  controller: AbortController;
  approval?: { id: string; finish(decision: ApprovalDecision): void };
}

/** Owns in-memory sessions and binds controls to the particular active turn and approval. */
export class AgentSessions {
  private state: AgentSnapshot;
  private readonly running = new Map<string, Run>();
  private readonly threads = new Map<string, AgentThread>();

  constructor(
    private readonly mock: () => AgentThread,
    private readonly changed: (snapshot: AgentSnapshot) => void,
    private readonly cursor?: (workspace: string) => AgentThread,
  ) {
    this.state = { revision: 0, sessions: [], cursorAvailable: Boolean(cursor) };
  }

  snapshot() {
    return this.state;
  }

  create(provider: AgentProvider = 'mock', workspace?: string, projectId?: string) {
    if (this.state.sessions.length >= agentLimits.sessions) throw new YokaiError('BUSY', 'Session limit reached for this launch.');
    let thread: AgentThread;
    if (provider === 'cursor') {
      if (!this.cursor || !workspace) throw new YokaiError('NOT_FOUND', 'Cursor CLI and a workspace are required.');
      thread = this.cursor(workspace);
    } else {
      thread = this.mock();
    }
    const id = randomUUID();
    this.threads.set(id, thread);
    const number = this.state.sessions.filter((session) => session.provider === provider).length + 1;
    const title = (provider === 'cursor' ? 'Cursor session ' : 'Mock session ') + number;
    this.publish([...this.state.sessions, { id, title, provider, projectId, turns: [] }]);
    return id;
  }

  send({ sessionId, prompt, scenario }: Actions['sendAgentPrompt']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const thread = this.threads.get(sessionId);
    if (!session || !thread) throw new YokaiError('NOT_FOUND', 'Session is unavailable.');
    if (this.running.has(sessionId)) throw new YokaiError('BUSY', 'A response is already running in this session.');
    if (session.turns.length >= agentLimits.turns) throw new YokaiError('BUSY', 'This session is full. Start a new session.');
    const run: Run = { id: randomUUID(), controller: new AbortController() };
    this.running.set(sessionId, run);
    this.update(sessionId, (current) => ({
      ...current, turns: [...current.turns, { id: run.id, prompt, response: '', status: 'running' }],
    }));
    void this.execute(sessionId, thread, run, { prompt, scenario });
  }

  stop({ sessionId, turnId }: Actions['stopAgentTurn']['args']) {
    const run = this.running.get(sessionId);
    if (run?.id !== turnId) return;
    run.controller.abort();
  }

  answer({ sessionId, turnId, approvalId, approve }: Actions['answerAgentApproval']['args']) {
    const run = this.running.get(sessionId);
    if (run?.id !== turnId || run.approval?.id !== approvalId || run.controller.signal.aborted) {
      throw new YokaiError('NOT_FOUND', 'This approval is no longer pending.');
    }
    run.approval.finish(approve ? 'approved' : 'denied');
  }

  async stopAll() {
    for (const run of this.running.values()) run.controller.abort();
    await Promise.allSettled([...this.threads.values()].map(async (thread) => thread.close()));
  }

  private publish(sessions: AgentSession[]) {
    this.state = { ...this.state, revision: this.state.revision + 1, sessions };
    this.changed(this.state);
  }

  private update(sessionId: string, change: (session: AgentSession) => AgentSession) {
    this.publish(this.state.sessions.map((session) => session.id === sessionId ? change(session) : session));
  }

  private updateTurn(sessionId: string, run: Run, change: (turn: AgentTurn) => AgentTurn) {
    this.update(sessionId, (session) => ({
      ...session, turns: session.turns.map((turn) => turn.id === run.id ? change(turn) : turn),
    }));
  }

  private async execute(sessionId: string, thread: AgentThread, run: Run, input: Parameters<AgentThread['run']>[0]) {
    const { signal } = run.controller;
    let remaining: number = agentLimits.response;
    let truncated = false;
    try {
      await thread.run(input, {
        signal,
        requestApproval: (description, details) => this.requestApproval(sessionId, run, description, details),
        emitText: (chunk) => {
          if (signal.aborted || truncated || !chunk) return;
          truncated = chunk.length > remaining;
          const text = chunk.slice(0, remaining);
          remaining -= text.length;
          this.updateTurn(sessionId, run, (turn) => ({
            ...turn, response: turn.response + text, responseTruncated: truncated,
          }));
        },
      });
      signal.throwIfAborted();
      run.approval?.finish('cancelled');
      this.updateTurn(sessionId, run, (turn) => ({ ...turn, status: 'completed' }));
    } catch (error) {
      run.approval?.finish('cancelled');
      this.updateTurn(sessionId, run, (turn) => signal.aborted || (error instanceof YokaiError && error.code === 'CANCELLED')
        ? { ...turn, status: 'stopped' }
        : { ...turn, status: 'failed', error: problem(error, { code: 'INTERNAL', message: 'Agent response failed.' }).message.slice(0, 256) });
    } finally {
      this.running.delete(sessionId);
    }
  }

  private async requestApproval(sessionId: string, run: Run, description: string, details?: string) {
    const { signal } = run.controller;
    signal.throwIfAborted();
    if (run.approval) throw new YokaiError('BUSY', 'An approval is already pending.');
    const id = randomUUID();
    const decision = await new Promise<ApprovalDecision>((resolve) => {
      const finish = (outcome: ApprovalDecision) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        delete run.approval;
        resolve(outcome);
      };
      const cancel = () => finish('cancelled');
      const timeout = setTimeout(() => finish('expired'), mockAgentConfig.approvalTimeoutMs);
      signal.addEventListener('abort', cancel, { once: true });
      run.approval = { id, finish };
      this.updateTurn(sessionId, run, (turn) => ({ ...turn, approval: { id, description, details, status: 'pending' } }));
    });
    this.updateTurn(sessionId, run, (turn) => ({ ...turn, approval: { id, description, details, status: decision } }));
    if (decision === 'cancelled') throw new YokaiError('CANCELLED', 'Approval was cancelled.');
    return decision;
  }
}
