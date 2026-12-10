import { randomUUID } from 'node:crypto';
import { agentLimits, agentProviderNames, isExternalAgent, isNativeAgent, nativeAgentProvider, problem, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentModel, AgentProvider, AgentSession, AgentSnapshot, AgentTurn, ExternalAgentProvider, NativeAgentProvider, NativeModels } from '@yokai/workbench-contract';
import { mockAgentConfig } from '../config/constants';
import type { AgentThread, ExternalAgentFactory } from './adapter';
import { interruptTurn } from './history';
import type { AgentResumeRecord, SavedAgentSession } from './history';
import { externalThreadTitle, readThreadTitle, shortThreadTitle, threadTitlePrompt } from './thread-title';

type ApprovalDecision = 'approved' | 'denied' | 'expired' | 'cancelled';

const threadTitleTimeoutMs = 20_000;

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
  private readonly standaloneRoots = new Map<string, string>();
  private readonly resumable = new Map<string, AgentResumeRecord>();
  private readonly bindings = new WeakMap<AgentThread, { roots: string[]; projectId?: string }>();
  private readonly configuring = new Set<string>();
  private readonly titleRequests = new Map<AbortController, Promise<void>>();

  constructor(
    private readonly mock: () => AgentThread,
    private readonly changed: (snapshot: AgentSnapshot) => void,
    private readonly external: Partial<Record<ExternalAgentProvider, ExternalAgentFactory>> = {},
    private readonly native: Partial<Record<NativeAgentProvider, {
      model: AgentModel;
      create: (previousTurns: () => readonly AgentTurn[]) => AgentThread;
      generateTitle?: (prompt: string, signal: AbortSignal) => Promise<string | undefined>;
    }>> = {},
  ) {
    const nativeModels: NativeModels = {};
    for (const provider of nativeAgentProvider.options) {
      const configured = native[provider];
      if (configured) nativeModels[provider] = configured.model;
    }
    this.state = { revision: 0, sessions: [], cursorAvailable: Boolean(external.cursor), codexAvailable: Boolean(external.codex),
      claudeAvailable: Boolean(external.claude), nativeModels };
  }

  snapshot() {
    return this.state;
  }

  restore(sessions: SavedAgentSession[], projectIds?: ReadonlySet<string>) {
    this.publish(sessions.map(({ resume, ...session }) => {
      const projectMissing = Boolean(session.projectId && projectIds && !projectIds.has(session.projectId));
      const restored = projectMissing ? { ...session, projectId: undefined } : session;
      if (isNativeAgent(restored.provider)) {
        const configured = this.native[restored.provider];
        const modelAvailable = configured && configured.model.id === restored.model?.id;
        return { ...restored, historyOnly: modelAvailable ? undefined : true as const };
      }
      if (projectMissing || !resume || !isExternalAgent(restored.provider)) return restored;
      this.resumable.set(restored.id, resume);
      return { ...restored, canResume: this.external[restored.provider] ? true : undefined };
    }));
  }

  savedSessions(): SavedAgentSession[] {
    return this.state.sessions.map((session) => ({ ...session, resume: this.resumable.get(session.id) }));
  }

  async resume(sessionId: string, validate: (roots: readonly string[], projectId?: string) => Promise<void>) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const record = this.resumable.get(sessionId);
    if (!session?.historyOnly || !session.canResume || !record) throw new YokaiError('FORBIDDEN', 'This saved session cannot be resumed.');
    if (session.turns.length >= agentLimits.turns) throw new YokaiError('BUSY', 'This thread is full. Start a new thread.');
    if (this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'This thread is already reconnecting.');
    this.configuring.add(sessionId);
    let thread: AgentThread | undefined;
    try {
      await validate(record.roots, session.projectId);
      if (this.resumable.get(sessionId) !== record) throw new YokaiError('CANCELLED', 'The thread workspace changed.');
      thread = this.makeThread(sessionId, session.provider, record.roots, session.projectId);
      if (!thread.resume) throw new YokaiError('FORBIDDEN', 'This provider does not support resumption.');
      this.threads.set(sessionId, thread);
      await thread.resume(record.sessionId);
      await validate(record.roots, session.projectId);
      if (this.resumable.get(sessionId) !== record) throw new YokaiError('CANCELLED', 'The thread workspace changed.');
      if (!session.projectId && record.roots[0]) this.standaloneRoots.set(sessionId, record.roots[0]);
      this.update(sessionId, (current) => ({ ...current, historyOnly: undefined, canResume: undefined }));
    } catch (error) {
      this.threads.delete(sessionId);
      await thread?.close();
      throw error;
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  setHistoryError(historyError?: string) {
    if (this.state.historyError === historyError) return;
    this.state = { ...this.state, revision: this.state.revision + 1, historyError };
    this.changed(this.state);
  }

  create(provider: AgentProvider = 'mock', roots: string[] = [], projectId?: string, model?: AgentModel) {
    if (this.state.sessions.length >= agentLimits.sessions) throw new YokaiError('BUSY', 'Thread history has reached its current limit.');
    const id = randomUUID();
    this.threads.set(id, this.makeThread(id, provider, roots, projectId, model));
    if (!projectId && roots[0]) this.standaloneRoots.set(id, roots[0]);
    const titles = new Set(this.state.sessions.map((session) => session.title));
    const prefix = `${agentProviderNames[provider]} session `;
    let number = 1;
    while (titles.has(prefix + number)) number++;
    const title = prefix + number;
    this.publish([...this.state.sessions, { id, title, provider, projectId, model: isNativeAgent(provider) ? this.native[provider]?.model : model, turns: [] }]);
    return id;
  }

  async switchAgent({ sessionId, provider }: Actions['switchAgent']['args'], prepare: (
    projectId?: string, standaloneRoot?: string,
  ) => Promise<{ roots: string[]; model?: AgentModel } | undefined>) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session || session.historyOnly) throw new YokaiError('NOT_FOUND', 'This thread cannot switch agents.');
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'Stop or finish the current turn before switching agents.');
    if (session.turns.length >= agentLimits.turns) throw new YokaiError('BUSY', 'This thread is full. Start a new thread.');
    if ((isExternalAgent(provider) && !this.external[provider]) || (isNativeAgent(provider) && !this.native[provider])) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
    this.configuring.add(sessionId);
    try {
      const setup = await prepare(session.projectId, this.standaloneRoots.get(sessionId));
      if (!setup) return;
      if (this.state.sessions.find(({ id }) => id === sessionId)?.projectId !== session.projectId) {
        throw new YokaiError('CANCELLED', 'The thread project changed. Choose the agent again.');
      }
      const previous = this.threads.get(sessionId);
      const next = this.makeThread(sessionId, provider, setup.roots, session.projectId, setup.model);
      this.threads.set(sessionId, next);
      this.resumable.delete(sessionId);
      if (!session.projectId && setup.roots[0]) this.standaloneRoots.set(sessionId, setup.roots[0]);
      this.update(sessionId, (current) => ({
        ...current, provider, model: isNativeAgent(provider) ? this.native[provider]?.model : setup.model, models: undefined, newAgentSession: true,
        turns: current.turns.map((turn) => turn.provider ? turn : { ...turn, provider: current.provider }),
      }));
      await previous?.close();
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  send({ sessionId, prompt, scenario }: Actions['sendAgentPrompt']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'Session is unavailable.');
    if (session.historyOnly) throw new YokaiError('FORBIDDEN', 'Start a new thread to send a message.');
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    if (session.turns.length >= agentLimits.turns) throw new YokaiError('BUSY', 'This session is full. Start a new session.');
    let thread = this.threads.get(sessionId);
    if (!thread && !isExternalAgent(session.provider)) {
      thread = this.makeThread(sessionId, session.provider, []);
      this.threads.set(sessionId, thread);
    }
    if (!thread) throw new YokaiError('NOT_FOUND', 'Session is unavailable.');
    const run: Run = { id: randomUUID(), controller: new AbortController() };
    this.running.set(sessionId, run);
    this.update(sessionId, (current) => ({
      ...current, newAgentSession: undefined,
      title: current.turns.length === 0 ? shortThreadTitle(prompt) || current.title : current.title,
      turns: [...current.turns, {
        id: run.id, provider: current.provider, prompt, response: '', status: 'running',
        ...(isNativeAgent(current.provider) && current.newAgentSession ? { startsContext: true } : {}),
      }],
    }));
    void this.execute(sessionId, thread, run, { prompt, scenario });
  }

  async setModel({ sessionId, modelId }: Actions['setAgentModel']['args']) {
    const thread = this.threads.get(sessionId);
    if (!thread?.setModel) throw new YokaiError('NOT_FOUND', 'This thread does not support model selection.');
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    this.configuring.add(sessionId);
    try {
      await thread.setModel(modelId);
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  detachProject(projectId: string) {
    if (!this.state.sessions.some((session) => session.projectId === projectId)) return;
    this.publish(this.state.sessions.map((session) => {
      if (session.projectId !== projectId) return session;
      this.resumable.delete(session.id);
      return { ...session, projectId: undefined, canResume: undefined };
    }));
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

  async stopAll(onExit = false) {
    const runs = [...this.running.values()];
    if (onExit && runs.length > 0) {
      this.running.clear();
      this.publish(this.state.sessions.map((session) => ({ ...session, turns: session.turns.map(interruptTurn) })));
    }
    for (const run of runs) run.controller.abort();
    for (const controller of this.titleRequests.keys()) controller.abort();
    await Promise.allSettled([
      ...this.titleRequests.values(),
      ...[...this.threads.values()].map(async (thread) => thread.close()),
    ]);
  }

  private publish(sessions: AgentSession[]) {
    this.state = { ...this.state, revision: this.state.revision + 1, sessions };
    this.changed(this.state);
  }

  private makeThread(id: string, provider: AgentProvider, roots: string[], projectId?: string, model?: AgentModel) {
    if (provider === 'mock') return this.mock();
    if (isNativeAgent(provider)) {
      const configured = this.native[provider];
      if (!configured) throw new YokaiError('NOT_FOUND', `No ${agentProviderNames[provider]} model is configured.`);
      return configured.create(() => {
        const turns = this.state.sessions.find((session) => session.id === id)?.turns ?? [];
        return turns.at(-1)?.startsContext ? [] : turns.slice(0, -1);
      });
    }
    const [workspace, ...additionalRoots] = roots;
    const create = this.external[provider];
    if (!create || !workspace) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} and a workspace are required.`);
    const thread = create(workspace, additionalRoots, (models) => {
      if (this.threads.get(id) !== thread) return;
      this.update(id, (session) => ({
        ...session, models, model: models?.options.find((option) => option.id === models.current) ?? session.model,
      }));
    }, model?.id);
    this.bindings.set(thread, { roots, projectId });
    return thread;
  }

  private update(sessionId: string, change: (session: AgentSession) => AgentSession) {
    this.publish(this.state.sessions.map((session) => session.id === sessionId ? change(session) : session));
  }

  private updateTurn(sessionId: string, run: Run, change: (turn: AgentTurn) => AgentTurn) {
    if (this.running.get(sessionId) !== run) return;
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
        requestApproval: (description, details, approvalSignal) => this.requestApproval(sessionId, run, description, details, approvalSignal),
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
      const remoteId = thread.resumableSession?.();
      const binding = this.bindings.get(thread);
      const current = this.state.sessions.find(({ id }) => id === sessionId);
      if (remoteId && binding && current && binding.projectId === current.projectId) {
        this.resumable.set(sessionId, { sessionId: remoteId, roots: binding.roots });
      }
      run.approval?.finish('cancelled');
      this.updateTurn(sessionId, run, (turn) => ({ ...turn, status: 'completed' }));
      const firstReply = current?.turns.find((turn) => turn.response.trim() && (turn.status === 'completed' || turn.id === run.id));
      if (current && firstReply?.id === run.id) this.generateTitle(current, firstReply);
    } catch (error) {
      run.approval?.finish('cancelled');
      this.updateTurn(sessionId, run, (turn) => signal.aborted || (error instanceof YokaiError && error.code === 'CANCELLED')
        ? { ...turn, status: 'stopped' }
        : { ...turn, status: 'failed', error: problem(error, { code: 'INTERNAL', message: 'Agent response failed.' }).message.slice(0, 256) });
    } finally {
      this.running.delete(sessionId);
    }
  }

  private generateTitle(session: AgentSession, turn: AgentTurn) {
    const provider = session.provider;
    const model = session.models?.current ?? session.model?.id;
    const external = isExternalAgent(provider) ? this.external[provider] : undefined;
    const native = isNativeAgent(provider) ? this.native[provider]?.generateTitle : undefined;
    if (!external && !native) return;

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(threadTitleTimeoutMs)]);
    const prompt = threadTitlePrompt(turn);
    const request = (async () => {
      try {
        const output = external ? await externalThreadTitle(external, model, prompt, signal) : await native?.(prompt, signal);
        const title = readThreadTitle(output);
        if (!signal.aborted && title) this.update(session.id, (current) => ({ ...current, title }));
      } catch {
        // The prompt excerpt remains usable when a provider cannot generate a title.
      }
    })().finally(() => this.titleRequests.delete(controller));
    this.titleRequests.set(controller, request);
  }

  private async requestApproval(sessionId: string, run: Run, description: string, details?: string, approvalSignal?: AbortSignal) {
    const signal = approvalSignal ? AbortSignal.any([run.controller.signal, approvalSignal]) : run.controller.signal;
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
