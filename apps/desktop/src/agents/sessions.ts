import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { plainMentions, defaultPreferences, visualLimits, agentActivityLimits, activityDiffLineLimit, agentLimits, agentProviderNames, isExternalAgent, isNativeAgent, nativeAgentProvider, openPaneTabs, problem, sameRequest, threadRequestLimit, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentAnswer, AgentAttachment, AgentQuestion, AgentQuestionRequest, ApprovalView, Actions, AgentModel, AgentModelSettings, AgentProvider, AgentSession, AgentSnapshot, AgentToolCall, AgentTurn, ExternalAgentProvider, NativeAgentProvider, NativeModels, Preferences, ThreadRequest, WorkspaceBrowserTab } from '@yokai/workbench-contract';
import { approvesWithoutAsking } from './access';
import { nextFilesPane } from './files-pane';
import { instructionsText, withInstructions } from './instructions';
import { shownView } from './approval-view';
import type { ApprovalSubject } from './access';
import type { AgentThread, ApprovalOutcome, DevServerReport, ExternalAgentFactory, TurnBrowser, TurnDevServer, TurnThreads } from './adapter';
import { namesOwnCall } from './own-calls';
import { interruptTurn, settleWork } from './history';
import type { AgentResumeRecord, SavedAgentSession } from './history';
import { externalText } from './external-text';
import { commitMessagePrompt, externalCommitMessage, externalThreadTitle, readCommitMessage, readThreadTitle, shortThreadTitle, threadTitlePrompt } from './thread-title';
import { conversationHandoff, promptWithSummary, promptWithTranscript } from './transcript-context';
import type { ExternalContextSummary } from './transcript-context';
import { ContextWindowError } from './context-window';
import { recorded, toldOutput } from './terminal-attachment';
import { withUndone } from './undo';
import type { FileSnapshots } from '../projects/file-snapshots';
import { answersFit, settleTools, withThought, withTool } from './turn-record';
import type { nativeThread, NativeContextSummary, NativeModel } from './native-thread';
import { removeThreadFolder } from '../projects/thread-folders';
import { baseBranch, dropWorktrees, removeWorktree, restoreWorktrees, worktreeRoots } from '../projects/worktree';
import type { Worktree } from '../projects/worktree';
import { sitesAllowedBy } from '../shared/browse';
import type { BrowseRequest, BrowseResult } from '../shared/browse';

type ApprovalDecision = ApprovalOutcome | 'cancelled';

const threadTitleTimeoutMs = 20_000;
const writeTimeoutMs = 60_000;
const writeLimit = 8_000;
/** Agent sessions kept connected. Any thread past this reconnects when it is next opened. */
export const liveThreadLimit = 8;

interface Run {
  id: string;
  controller: AbortController;
  startedTime: number;
  preparing?: Promise<string>;
  remoteTurnId?: string;
  steer?: (prompt: string) => Promise<void>;
  steering?: Promise<void>;
  approval?: { id: string; plan: boolean; allowsEdits?: true; finish(decision: ApprovalDecision): void };
  question?: { id: string; questions: AgentQuestion[]; finish(answers: AgentAnswer[] | null): void };
  /** The agent used the browser, which has to be told when the turn ends. */
  browsed?: true;
  /** The agent's own reports of its calls to the browser, the dev server and other threads, which are left out. */
  ownCalls: Set<string>;
  /** What the agent is given in place of the message, when the conversation goes with it. */
  conversation?: string;
  /** What was undone since the last message, for the agent to be told. */
  undone?: AgentSession['undone'];
}

interface NativeProvider {
  model: AgentModel;
  create(previousTurns: () => readonly AgentTurn[], summary: NonNullable<Parameters<typeof nativeThread>[4]>,
    helper?: Parameters<typeof nativeThread>[5], scope?: { project?: string; thread?: string }): AgentThread;
  generateTitle?(prompt: string, signal: AbortSignal): Promise<string | undefined>;
  /** The model itself, for a review, which has its own loop and tools. */
  adapter?: NativeModel;
}

function clearWorkspacePaths(pane: AgentSession['filesPane']): AgentSession['filesPane'] {
  return pane && (pane.open !== undefined || pane.tab !== undefined || pane.tabs !== undefined || pane.width !== undefined)
    ? { open: pane.open, tab: pane.tab, tabs: pane.tabs, treeHidden: pane.treeHidden, width: pane.width, expanded: [] } : undefined;
}

/** Owns in-memory sessions and binds controls to the particular active turn and approval. */
export class AgentSessions {
  /** The websites each thread's agent was allowed to use. */
  private readonly sites = new Map<string, Set<string>>();
  private state: AgentSnapshot;
  private readonly running = new Map<string, Run>();
  private readonly threads = new Map<string, AgentThread>();
  private readonly standaloneRoots = new Map<string, string>();
  private readonly checkouts = new Map<string, Worktree[]>();
  /** The folders each project thread started with. */
  private readonly folders = new Map<string, readonly string[]>();
  private readonly resumable = new Map<string, AgentResumeRecord>();
  private readonly nativeSummaries = new Map<string, NativeContextSummary>();
  private readonly externalSummaries = new Map<string, ExternalContextSummary>();
  private readonly saved = new WeakMap<AgentSession, SavedAgentSession>();
  private readonly bindings = new WeakMap<AgentThread, { roots: string[]; projectId?: string }>();
  private readonly configuring = new Set<string>();
  /** Busy threads whose agent session is to be closed once it is free, to read its tools again. */
  private readonly outdated = new Set<string>();
  private readonly titleRequests = new Map<AbortController, Promise<void>>();
  /** The instructions each agent session was last given, so they are not repeated on every message. */
  private readonly instructed = new WeakMap<AgentThread, string>();

  constructor(
    private readonly mock: () => AgentThread,
    private readonly changed: (snapshot: AgentSnapshot) => void,
    private readonly external: Partial<Record<ExternalAgentProvider, ExternalAgentFactory>> = {},
    private readonly native: Partial<Record<NativeAgentProvider, NativeProvider>> = {},
    private readonly preferences: () => Preferences = () => defaultPreferences,
    private readonly browse?: (request: BrowseRequest) => Promise<BrowseResult>,
    private readonly snapshots?: Pick<FileSnapshots, 'before' | 'after' | 'prune'>,
    private readonly devServers?: {
      read(sessionId: string): Promise<DevServerReport>;
      start(sessionId: string, command: string, signal: AbortSignal): Promise<DevServerReport>;
    },
    private readonly searchThreads?: (query: string, within: { projectId: string; except: string }) => { id: string; snippet: string }[],
  ) {
    const nativeModels: NativeModels = {};
    for (const provider of nativeAgentProvider.options) {
      const configured = native[provider];
      if (configured) nativeModels[provider] = configured.model;
    }
    this.state = { revision: 0, sessions: [], grokAvailable: Boolean(external.grok), codexAvailable: Boolean(external.codex),
      claudeAvailable: Boolean(external.claude), cursorAvailable: Boolean(external.cursor), nativeModels };
  }

  snapshot() {
    return this.state;
  }

  setExternalProvider(provider: ExternalAgentProvider, factory: ExternalAgentFactory | undefined) {
    const available = Boolean(factory);
    const wasAvailable = Boolean(this.external[provider]);
    this.external[provider] = factory;
    if (wasAvailable === available) return;
    const availability = `${provider}Available` as const;
    this.state = { ...this.state, [availability]: available };
    const canResume = available ? true : undefined;
    const sessions = this.state.sessions;
    const affected = (session: AgentSession) => session.provider === provider && session.historyOnly &&
      this.resumable.has(session.id) && !session.worktree?.removed && session.canResume !== canResume;
    this.publish(sessions.some(affected) ? sessions.map((session) => affected(session) ? { ...session, canResume } : session) : sessions);
  }

  /** Asks an agent for its commands without creating a thread. */
  async discoverCommands(provider: ExternalAgentProvider, roots: string[], signal: AbortSignal) {
    const [workspace, ...additionalRoots] = roots;
    const create = this.external[provider];
    if (!create || !workspace) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} and a workspace are required.`);
    const thread = create(workspace, additionalRoots, () => {});
    const cancel = () => { void thread.close(); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      signal.throwIfAborted();
      return await thread.discoverCommands?.() ?? [];
    } finally {
      signal.removeEventListener('abort', cancel);
      await thread.close();
    }
  }

  threadExecutable(sessionId: string) {
    return this.threads.get(sessionId)?.executable;
  }

  setNativeProvider(provider: NativeAgentProvider, configured: NativeProvider | undefined) {
    const previousModel = this.native[provider]?.model.id;
    this.native[provider] = configured;
    if (previousModel === configured?.model.id) return;

    const nativeModels = { ...this.state.nativeModels };
    if (configured) nativeModels[provider] = configured.model;
    else delete nativeModels[provider];
    this.state = { ...this.state, nativeModels };
    const hasChanged = (session: AgentSession) => session.provider === provider &&
      Boolean(session.historyOnly) !== (!configured || session.model?.id !== configured.model.id);
    const { sessions } = this.state;
    this.publish(sessions.some(hasChanged) ? sessions.map((session) => hasChanged(session)
      ? { ...session, historyOnly: configured && session.model?.id === configured.model.id ? undefined : true }
      : session) : sessions);
  }

  turnDetails({ sessionId, turnId, toolCallId }: Omit<Actions['readTurnDetails']['args'], 'requestId'>): Actions['readTurnDetails']['result'] {
    const turn = this.state.sessions.find(({ id }) => id === sessionId)?.turns.find(({ id }) => id === turnId);
    const calls = turn?.toolCalls?.filter(({ id }) => toolCallId === undefined || id === toolCallId) ?? [];
    if (!turn || (toolCallId !== undefined && !calls.length)) throw new YokaiError('NOT_FOUND', 'These details are no longer listed in Activity.');
    return {
      // A whole turn is read for its changes, and its calls' input and output could run to megabytes.
      calls: calls.map(({ id, input, output, terminalOutput, diffs }) => ({
        id, ...(toolCallId !== undefined && { input, output, terminalOutput }),
        diffs: diffs?.map(({ path, before, after }) => ({ path, before, after })),
      })),
      ...(toolCallId === undefined && turn.turnDiff && { turnDiff: turn.turnDiff }),
    };
  }

  /** Only a picture listed on the reply can be read. */
  turnVisual({ sessionId, turnId, visualId }: Actions['readTurnVisual']['args']) {
    const turn = this.state.sessions.find(({ id }) => id === sessionId)?.turns.find(({ id }) => id === turnId);
    const visual = turn?.visuals?.find(({ id }) => id === visualId);
    if (!visual) throw new YokaiError('NOT_FOUND', 'This page is no longer in the reply.');
    return { html: visual.html, ...(visual.app && { app: visual.app }) };
  }

  turnImage({ sessionId, turnId, path }: Actions['readTurnImage']['args']) {
    const turn = this.state.sessions.find(({ id }) => id === sessionId)?.turns.find(({ id }) => id === turnId);
    if (!turn?.images?.includes(path)) throw new YokaiError('NOT_FOUND', 'This picture is no longer listed in the reply.');
    return path;
  }

  activityFile({ sessionId, turnId, toolCallId, path, diffLine }: Actions['readActivityFile']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const call = session?.turns.find(({ id }) => id === turnId)?.toolCalls?.find(({ id }) => id === toolCallId);
    const location = call?.paths?.find((entry) => entry.path === path);
    const diff = call?.diffs?.find((entry) => entry.path === path);
    if (!session || (!location && !diff)) {
      throw new YokaiError('NOT_FOUND', 'This file is no longer listed in Activity.');
    }
    if (diffLine !== undefined && (!diff || diffLine > Math.max(1, diff.after.match(/[^\n]*\n|[^\n]+$/g)?.length ?? 0))) {
      throw new YokaiError('INVALID_INPUT', 'This line is outside the Activity diff preview.');
    }
    return diffLine === undefined ? location?.line : diffLine + (diff?.startLine ?? 1) - 1;
  }

  private updateActivityDiff({ sessionId, turnId, toolCallId, path }: Omit<Actions['setActivityDiffContext']['args'], 'change'>,
    update: (diff: NonNullable<AgentToolCall['diffs']>[number]) => NonNullable<AgentToolCall['diffs']>[number]) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const turn = session?.turns.find(({ id }) => id === turnId);
    const call = turn?.toolCalls?.find(({ id }) => id === toolCallId);
    const diff = call?.diffs?.find((entry) => entry.path === path);
    if (!turn || !call || !diff) throw new YokaiError('NOT_FOUND', 'This Activity diff is unavailable.');
    const updated = update(diff);
    if (updated === diff) return;
    this.update(sessionId, (current) => ({
      ...current,
      turns: current.turns.map((entry) => entry === turn ? {
        ...entry,
        toolCalls: entry.toolCalls?.map((tool) => tool === call ? {
          ...tool, diffs: tool.diffs?.map((item) => item === diff ? updated : item),
        } : tool),
      } : entry),
    }));
  }

  setActivityDiffContext({ change, ...target }: Actions['setActivityDiffContext']['args']) {
    this.updateActivityDiff(target, (diff) => {
      const expanded = new Set(diff.expandedContext);
      if (change.expanded) expanded.add(change.key);
      else expanded.delete(change.key);
      const next = [...expanded].slice(-activityDiffLineLimit);
      return { ...diff, expandedContext: next.length ? next : undefined };
    });
  }

  setActivityDiffPosition({ view, scroll, change, ...target }: Actions['setActivityDiffPosition']['args']) {
    this.updateActivityDiff(target, (diff) => {
      const current = diff.position;
      const saved = current?.[view];
      const selected = change ?? current?.change;
      if (saved?.top === scroll.top && saved.left === scroll.left && current?.change === selected) return diff;
      return { ...diff, position: { ...current, [view]: scroll, change: selected } };
    });
  }

  setActivityDisclosure({ sessionId, turnId, target, open }: Actions['setActivityDisclosure']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const turn = session?.turns.find(({ id }) => id === turnId);
    if (!turn) throw new YokaiError('NOT_FOUND', 'This Activity panel is unavailable.');
    const flag = open ? true as const : undefined;
    let updated: AgentTurn;
    if (target.kind === 'activity') {
      updated = { ...turn, activityOpen: flag };
    } else {
      const call = turn.toolCalls?.find(({ id }) => id === target.toolCallId);
      if (!call) throw new YokaiError('NOT_FOUND', 'This Activity tool is unavailable.');
      const disclosure = target.kind === 'group' ? { groupOpen: flag } : target.kind === 'line' ? { lineOpen: flag } : { detailsOpen: open };
      updated = { ...turn, toolCalls: turn.toolCalls?.map((item) => item === call ? { ...item, ...disclosure } : item) };
    }
    this.update(sessionId, (current) => ({ ...current, turns: current.turns.map((item) => item === turn ? updated : item) }));
  }

  runningSessions() {
    return [...this.running.keys()];
  }

  /** Asks the thread's agent to name these changes, as it names threads. */
  async writeCommitMessage(sessionId: string, diff: string, requestSignal: AbortSignal) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    const model = session.models?.current ?? session.model?.id;
    const helper = this.helper();
    const external = !helper && isExternalAgent(session.provider) ? this.external[session.provider] : undefined;
    const native = helper ?? (isNativeAgent(session.provider) ? this.native[session.provider]?.generateTitle : undefined);
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(threadTitleTimeoutMs)]);
    const prompt = commitMessagePrompt(diff, this.preferences().commitPrompt);
    const output = external ? await externalCommitMessage(external, model, prompt, signal) : await native?.(prompt, signal);
    const message = readCommitMessage(output);
    if (!message) throw new YokaiError('NOT_FOUND', 'This agent could not write a commit message. Type one instead.');
    return message;
  }

  /**
   * Text the Pull requests tab asked for, from the helper model or else the agent the person last used.
   * It is locked down as a review is, in an empty folder, and nothing it asks for is allowed.
   */
  async writeText(instructions: string, requestSignal: AbortSignal) {
    const { helperModel, agent, models } = this.preferences();
    const connected = this.reviewers().map(({ id }) => id);
    const latest = this.state.sessions.flatMap(({ provider, turns }) => turns.map(({ startedAt = 0 }) => ({ provider, startedAt })))
      .sort((a, b) => b.startedAt - a.startedAt)[0]?.provider;
    const wanted = helperModel !== 'thread' && this.native[helperModel]?.adapter ? helperModel : agent !== 'last' ? agent : latest;
    const id = connected.find((item) => item === wanted) ?? connected[0];
    if (!id) throw new YokaiError('NOT_FOUND', 'No agent is connected.');
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(writeTimeoutMs)]);
    const external = this.externalFactory(id);
    const output = external
      ? await externalText(external, isExternalAgent(id) ? models[id]?.modelId : undefined, 'write', instructions, writeLimit, signal)
      : (await this.nativeModel(id)!.reply([{ role: 'user', text: instructions }], [], { signal, emitText: () => {}, maxTokens: 1_024 })).text;
    signal.throwIfAborted();
    return output.slice(0, writeLimit);
  }

  /** The connected agents that can review. */
  reviewers() {
    return [
      ...(Object.keys(this.external) as ExternalAgentProvider[]).filter((id) => this.external[id]),
      ...(Object.keys(this.native) as NativeAgentProvider[]).filter((id) => this.native[id]?.adapter),
    ].map((id) => ({ id }));
  }

  externalFactory(id: AgentProvider) {
    return isExternalAgent(id) ? this.external[id] : undefined;
  }

  nativeModel(id: AgentProvider) {
    return isNativeAgent(id) ? this.native[id]?.adapter : undefined;
  }

  /** The checkouts of the threads that have their own. */
  worktrees() {
    return [...this.checkouts.values()].flat();
  }

  workspace(sessionId: string) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    return { projectId: session.projectId, folders: this.folders.get(sessionId), worktrees: this.checkouts.get(sessionId), standaloneRoot: this.standaloneRoots.get(sessionId) ?? this.resumable.get(sessionId)?.roots[0] };
  }

  /** The threads that work in the same checkout: a thread and its forks. */
  sharingWorktree(sessionId: string) {
    const checkout = this.checkouts.get(sessionId)?.[0]?.checkout;
    return checkout ? this.state.sessions.filter(({ id }) => this.checkouts.get(id)?.[0]?.checkout === checkout).map(({ id }) => id) : [];
  }

  /** The branch checked out now, which a thread or the person may have switched. */
  noteBranch(sessionId: string, branch: string) {
    const { worktree } = this.state.sessions.find(({ id }) => id === sessionId) ?? {};
    if (!worktree || worktree.removed || worktree.branch === branch) return;
    for (const id of this.sharingWorktree(sessionId)) this.update(id, (session) => ({ ...session, worktree: { branch } }));
  }

  /** What a host now says of a request opened in this thread. */
  noteRequest(sessionId: string, request: ThreadRequest) {
    const requests = this.state.sessions.find(({ id }) => id === sessionId)?.requests ?? [];
    const known = requests.find(({ url }) => sameRequest(url, request.url));
    if (isDeepStrictEqual(known, request) || (!known && requests.length >= threadRequestLimit)) return;
    this.update(sessionId, (session) => ({ ...session, requests: known ? requests.map((item) => item === known ? request : item) : [...requests, request] }));
  }

  /** Closes the agents in a checkout, then replaces its record with what `change` makes of it. Nothing starts there meanwhile. */
  private async changeWorktree(sessionId: string, change: (worktrees: Worktree[]) => Promise<{ worktrees: Worktree[]; view: NonNullable<AgentSession['worktree']> }>,
    removed: boolean) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const worktrees = this.checkouts.get(sessionId);
    if (!session?.worktree || !worktrees) throw new YokaiError('NOT_FOUND', 'This thread has no worktree.');
    if (Boolean(session.worktree.removed) === removed) throw new YokaiError('INVALID_INPUT', removed ? 'The worktree is already removed.' : 'The worktree is still there.');
    const threads = this.sharingWorktree(sessionId);
    if (threads.some((id) => this.running.has(id) || this.configuring.has(id))) throw new YokaiError('BUSY', 'Stop the agent working in this worktree first.');
    for (const id of threads) this.configuring.add(id);
    try {
      const next = await change(worktrees);
      const closing: AgentThread[] = [];
      for (const id of threads) {
        this.checkouts.set(id, next.worktrees);
        const thread = this.threads.get(id);
        this.update(id, (current) => {
          const external = isExternalAgent(current.provider);
          if (removed && external && thread) {
            closing.push(thread);
            this.threads.delete(id);
          }
          const resumes = !removed && external && !current.movedTo && this.resumable.has(id) && this.external[current.provider as ExternalAgentProvider];
          return { ...current, worktree: next.view, ...(external && !current.contextLimitReached && { canResume: resumes ? true : undefined,
            ...(removed && { historyOnly: true, forkableTurnIds: undefined, models: undefined, commands: undefined, work: settleWork(current.work) }) }) };
        });
      }
      await Promise.allSettled(closing.map(async (thread) => thread.close()));
    } finally {
      for (const id of threads) this.configuring.delete(id);
    }
  }

  /** `ready` runs once nothing stands in the way, before anything is deleted. */
  async removeWorktree(sessionId: string, ready: () => void = () => {}) {
    await this.changeWorktree(sessionId, async (current) => {
      const { worktrees, commits, branch } = await dropWorktrees(current, ready);
      const name = branch ?? worktrees[0]!.removed?.branch ?? worktrees[0]!.branch;
      const base = await baseBranch(worktrees[0]!);
      return { worktrees, view: { branch: name, removed: { commits, ...(base && { base }) } } };
    }, true);
  }

  async restoreWorktree(sessionId: string, signal: AbortSignal, prepare?: (worktrees: readonly Worktree[]) => Promise<void>) {
    await this.changeWorktree(sessionId, async (current) => {
      const worktrees = await restoreWorktrees(current, signal, prepare);
      return { worktrees, view: { branch: current[0]!.removed?.branch ?? worktrees[0]!.branch } };
    }, false);
    // An agent that never answered has no session to reconnect to, so it starts again.
    for (const id of this.sharingWorktree(sessionId)) {
      const session = this.state.sessions.find((item) => item.id === id)!;
      const { provider, projectId, turns } = session;
      if (!isExternalAgent(provider) || session.movedTo || turns.length || this.resumable.has(id) || !this.external[provider]) continue;
      const roots = worktreeRoots(this.folders.get(id) ?? [], this.checkouts.get(id));
      if (!roots.length) continue;
      const thread = this.makeThread(id, provider, roots, projectId, session.model, session.modelSettings);
      this.threads.set(id, thread);
      this.update(id, (item) => ({ ...item, historyOnly: undefined, canResume: undefined }));
      this.watchCommands(id, thread);
      this.watchThread(id, thread);
    }
  }

  /** Threads saved before they kept their own folders take the project's, before it changes. */
  keepFolders(projectId: string, roots: readonly string[]) {
    const loose = new Set(this.state.sessions.filter((session) => session.projectId === projectId && !this.folders.has(session.id)).map(({ id }) => id));
    if (!loose.size) return;
    for (const id of loose) this.folders.set(id, roots);
    this.publish(this.state.sessions.map((session) => loose.has(session.id) ? { ...session } : session));
  }

  setWorkspaceFilesState({ sessionId, ...patch }: Actions['setWorkspaceFilesState']['args']) {
    this.update(sessionId, (session) => ({ ...session, filesPane: nextFilesPane(session.filesPane, patch) }));
  }

  restore(sessions: SavedAgentSession[], projectIds?: ReadonlySet<string>) {
    this.standaloneRoots.clear();
    this.checkouts.clear();
    this.folders.clear();
    this.nativeSummaries.clear();
    this.externalSummaries.clear();
    this.publish(sessions.map(({ resume, standaloneRoot, worktreeFolders, projectFolders, nativeSummary, externalSummary, ...session }) => {
      const branch = session.worktree?.branch;
      if (branch && worktreeFolders) this.checkouts.set(session.id, worktreeFolders.map((folders) => ({ ...folders, branch: folders.branch ?? branch })));
      const projectMissing = Boolean(session.projectId && projectIds && !projectIds.has(session.projectId));
      if (session.projectId && projectFolders && !projectMissing) this.folders.set(session.id, projectFolders);
      const restored = projectMissing ? { ...session, projectId: undefined, filesPane: clearWorkspacePaths(session.filesPane) } : session;
      if (!session.projectId && standaloneRoot) this.standaloneRoots.set(session.id, standaloneRoot);
      if (isNativeAgent(restored.provider)) {
        if (nativeSummary) this.nativeSummaries.set(restored.id, nativeSummary);
        const configured = this.native[restored.provider];
        const modelAvailable = configured && configured.model.id === restored.model?.id;
        return { ...restored, historyOnly: modelAvailable ? undefined : true as const };
      }
      if (restored.movedTo) return { ...restored, historyOnly: true as const };
      if (isExternalAgent(restored.provider) && externalSummary) this.externalSummaries.set(restored.id, externalSummary);
      if (isExternalAgent(restored.provider) && restored.contextLimitReached) return { ...restored, historyOnly: undefined };
      if (projectMissing || !resume || !isExternalAgent(restored.provider)) return restored;
      this.resumable.set(restored.id, resume);
      return { ...restored, canResume: this.external[restored.provider] && !restored.worktree?.removed ? true : undefined };
    }));
  }

  /** A thread with nothing new to save keeps the same object, so storage can skip it. */
  savedSessions(): SavedAgentSession[] {
    return this.state.sessions.map((session) => {
      const resume = this.resumable.get(session.id);
      const standaloneRoot = this.standaloneRoots.get(session.id);
      const nativeSummary = this.nativeSummaries.get(session.id);
      const externalSummary = this.externalSummaries.get(session.id);
      const checkout = this.checkouts.get(session.id);
      const folders = this.folders.get(session.id);
      const last = this.saved.get(session);
      if (last && last.resume === resume && last.standaloneRoot === standaloneRoot &&
        last.nativeSummary === nativeSummary && last.externalSummary === externalSummary) return last;
      const next = { ...session, resume, standaloneRoot, nativeSummary, externalSummary, projectFolders: folders && [...folders],
        worktreeFolders: checkout };
      this.saved.set(session, next);
      return next;
    });
  }

  async resume(sessionId: string, validate: (roots: readonly string[], projectId?: string) => Promise<void>) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const record = this.resumable.get(sessionId);
    if (!session?.historyOnly || !session.canResume || !record) throw new YokaiError('FORBIDDEN', 'This saved session cannot be resumed.');
    if (this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'This thread is already reconnecting.');
    this.configuring.add(sessionId);
    let thread: AgentThread | undefined;
    try {
      await validate(record.roots, session.projectId);
      if (this.resumable.get(sessionId) !== record) throw new YokaiError('CANCELLED', 'The thread workspace changed.');
      thread = this.makeThread(sessionId, session.provider, record.roots, session.projectId);
      if (!thread.resume) throw new YokaiError('FORBIDDEN', 'This provider does not support resumption.');
      this.threads.set(sessionId, thread);
      this.watchCommands(sessionId, thread);
      this.watchThread(sessionId, thread);
      await thread.resume(record.sessionId);
      const turnIds = record.turnIds ?? await thread.recoverForkPoints?.(session.turns).catch(() => undefined);
      await validate(record.roots, session.projectId);
      if (this.resumable.get(sessionId) !== record) throw new YokaiError('CANCELLED', 'The thread workspace changed.');
      if (!session.projectId && record.roots[0]) this.standaloneRoots.set(sessionId, record.roots[0]);
      if (turnIds && !record.turnIds) this.resumable.set(sessionId, { ...record, turnIds });
      this.update(sessionId, (current) => ({ ...current, historyOnly: undefined, canResume: undefined,
        forkableTurnIds: thread?.fork && turnIds ? Object.keys(turnIds) : undefined }));
      this.closeIdle(sessionId);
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

  async fork(sessionId: string, turnId: string, validate: (roots: readonly string[], projectId?: string) => Promise<void>,
    signal: AbortSignal) {
    const source = this.state.sessions.find((session) => session.id === sessionId);
    const record = this.resumable.get(sessionId);
    const lastTurnId = record?.turnIds?.[turnId];
    const index = source?.turns.findIndex((turn) => turn.id === turnId) ?? -1;
    const target = source?.turns[index];
    if (!source || !isExternalAgent(source.provider) || source.historyOnly || !record || !lastTurnId ||
      target?.status !== 'completed' || target.provider !== source.provider || !source.forkableTurnIds?.includes(turnId)) {
      throw new YokaiError('FORBIDDEN', 'This reply cannot be forked.');
    }
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    const check = () => {
      signal.throwIfAborted();
      this.requireExternalProvider(source.provider);
      if (this.resumable.get(sessionId) !== record) throw new YokaiError('CANCELLED', 'The source thread or workspace changed.');
    };
    check();
    this.configuring.add(sessionId);
    const id = randomUUID();
    let thread: AgentThread | undefined;
    const cancel = () => { void thread?.close(); };
    try {
      await validate(record.roots, source.projectId);
      check();
      thread = this.makeThread(id, source.provider, record.roots, source.projectId);
      if (!thread.fork) throw new YokaiError('FORBIDDEN', 'This provider cannot fork a conversation.');
      signal.addEventListener('abort', cancel, { once: true });
      const fork = await thread.fork(record.sessionId, lastTurnId);
      if (fork.sessionId === record.sessionId) throw new YokaiError('PROTOCOL', `${agentProviderNames[source.provider]} did not create a separate thread.`);
      await validate(record.roots, source.projectId);
      check();
      const turns = source.turns.slice(0, index + 1);
      const turnIds = Object.fromEntries(turns.flatMap(({ id }) => {
        const remote = record.turnIds?.[id];
        return remote ? [[id, remote]] : [];
      }));
      const titles = new Set(this.state.sessions.map((session) => session.title));
      let title = ('Fork · ' + source.title).slice(0, 120);
      for (let n = 2; titles.has(title); n++) title = ('Fork ' + n + ' · ' + source.title).slice(0, 120);
      const model = fork.models.options.find((item) => item.id === fork.models.current);
      this.threads.set(id, thread);
      this.resumable.set(id, { sessionId: fork.sessionId, roots: record.roots, turnIds });
      if (!source.projectId) this.standaloneRoots.set(id, record.roots[0]!);
      // A fork carries on in the same files.
      const checkout = this.checkouts.get(sessionId);
      if (checkout) this.checkouts.set(id, checkout);
      const folders = this.folders.get(sessionId);
      if (folders) this.folders.set(id, folders);
      this.publish([...this.state.sessions, { id, title, provider: source.provider, projectId: source.projectId, worktree: source.worktree, turns,
        model, models: fork.models, forkableTurnIds: Object.keys(turnIds) }]);
      this.watchThread(id, thread);
      this.closeIdle(id);
      return id;
    } catch (error) {
      await thread?.close();
      throw error;
    } finally {
      signal.removeEventListener('abort', cancel);
      this.configuring.delete(sessionId);
    }
  }

  create(provider: AgentProvider = 'mock', roots: string[] = [], projectId?: string, model?: AgentModel, modelSettings?: AgentModelSettings, worktrees?: Worktree[],
    /** The project's own folders, where `roots` are those of a checkout. */
    folders: readonly string[] = roots) {
    const id = randomUUID();
    // Known before the agent starts, so its folder is seen as the checkout it is.
    if (worktrees?.length) this.checkouts.set(id, worktrees);
    try {
      if (isNativeAgent(provider)) model = this.requireNativeProvider(provider).model;
      else this.threads.set(id, this.makeThread(id, provider, roots, projectId, model, modelSettings));
    } catch (error) {
      this.checkouts.delete(id);
      throw error;
    }
    if (!projectId && roots[0]) this.standaloneRoots.set(id, roots[0]);
    if (projectId && folders.length) this.folders.set(id, folders);
    const titles = new Set(this.state.sessions.map((session) => session.title));
    const prefix = `${agentProviderNames[provider]} session `;
    let number = 1;
    while (titles.has(prefix + number)) number++;
    const title = prefix + number;
    this.publish([...this.state.sessions, { id, title, provider, projectId, ...(worktrees?.length && { worktree: { branch: worktrees[0]!.branch } }), model, turns: [] }]);
    this.watchCommands(id, this.threads.get(id));
    this.watchThread(id, this.threads.get(id));
    return id;
  }

  async switchAgent({ sessionId, provider, modelSettings }: Actions['switchAgent']['args'], prepare: (
    projectId?: string, standaloneRoot?: string,
  ) => Promise<{ roots: string[]; model?: AgentModel } | undefined>) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    // A thread without its saved session can still pick who continues from the transcript.
    const fromTranscript = Boolean(session?.historyOnly && isExternalAgent(session.provider) && isExternalAgent(provider) && session.turns.length);
    if (!session || session.movedTo || (session.historyOnly && !fromTranscript)) throw new YokaiError('NOT_FOUND', 'This thread cannot switch agents.');
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'Stop or finish the current turn before switching agents.');
    if ((isExternalAgent(provider) && !this.external[provider]) || (isNativeAgent(provider) && !this.native[provider])) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
    this.configuring.add(sessionId);
    try {
      const setup = await prepare(session.projectId, this.standaloneRoots.get(sessionId));
      if (!setup) return;
      const current = this.state.sessions.find(({ id }) => id === sessionId);
      if (!current) throw new YokaiError('CANCELLED', 'This thread was deleted.');
      if (current.projectId !== session.projectId) {
        throw new YokaiError('CANCELLED', 'The thread project changed. Choose the agent again.');
      }
      const previous = this.threads.get(sessionId);
      const model = isNativeAgent(provider) ? this.requireNativeProvider(provider).model : setup.model;
      if (isNativeAgent(provider) || fromTranscript) this.threads.delete(sessionId);
      else this.threads.set(sessionId, this.makeThread(sessionId, provider, setup.roots, session.projectId, model, modelSettings));
      this.resumable.delete(sessionId);
      this.nativeSummaries.delete(sessionId);
      this.externalSummaries.delete(sessionId);
      if (!session.projectId && setup.roots[0]) this.standaloneRoots.set(sessionId, setup.roots[0]);
      this.update(sessionId, (current) => ({
        ...current, provider, model, canResume: undefined, forkableTurnIds: undefined, models: undefined, work: undefined, commands: undefined, modelSettings, newAgentSession: true, contextLimitReached: undefined, usage: undefined,
        handoff: isExternalAgent(provider) && !fromTranscript && current.turns.length ? conversationHandoff(current.turns) : undefined,
        turns: current.turns.map((turn) => turn.provider ? turn : { ...turn, provider: current.provider }),
      }));
      this.watchCommands(sessionId, this.threads.get(sessionId));
      this.watchThread(sessionId, this.threads.get(sessionId));
      await previous?.close();
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  /** A thread that can be handed to another Mac: a project's, of an external agent, with a conversation and at rest. */
  movable(sessionId: string) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    const { provider, projectId } = session;
    if (!projectId || !isExternalAgent(provider) || !session.turns.length || session.movedTo || session.worktree?.removed) {
      throw new YokaiError('FORBIDDEN', 'This thread cannot be moved.');
    }
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'Stop or finish the current turn before moving this thread.');
    return { ...session, projectId, provider };
  }

  /** The thread stays to be read. Its work goes on elsewhere. */
  async markMoved(sessionId: string, to: string, turns: number) {
    if (this.movable(sessionId).turns.length !== turns) throw new YokaiError('BUSY', 'The thread changed while it was being moved. Try again.');
    const thread = this.threads.get(sessionId);
    this.threads.delete(sessionId);
    this.resumable.delete(sessionId);
    this.update(sessionId, (current) => ({
      ...current, movedTo: to, historyOnly: true, canResume: undefined, forkableTurnIds: undefined,
      models: undefined, commands: undefined, queued: undefined, work: settleWork(current.work),
    }));
    await thread?.close();
  }

  /** A thread from another Mac. Its agent starts afresh from the conversation. */
  adopt({ title, provider, projectId, turns }: Pick<AgentSession, 'title' | 'provider' | 'projectId' | 'turns'>, worktrees: Worktree[], folders: readonly string[] = []) {
    const id = randomUUID();
    this.checkouts.set(id, worktrees);
    if (folders.length) this.folders.set(id, folders);
    this.publish([...this.state.sessions, { id, title, provider, projectId, worktree: { branch: worktrees[0]!.branch }, turns: turns.map(interruptTurn), historyOnly: true }]);
    return id;
  }

  /** Renames, pins, archives or marks a thread. */
  organize({ sessionId, title, pinned, archived, unread }: Actions['updateAgentSession']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    if (archived && this.running.has(sessionId)) throw new YokaiError('BUSY', 'Stop or finish the current turn before archiving this thread.');
    this.update(sessionId, (current) => ({
      ...current,
      ...(title !== undefined && { title }),
      ...(pinned !== undefined && { pinned: pinned || undefined }),
      ...(archived !== undefined && { archived: archived || undefined }),
      ...(unread !== undefined && { unread: unread || undefined }),
    }));
  }

  /** Holds a message until the running turn ends. Null takes it back. */
  queue({ sessionId, prompt }: Actions['queueAgentPrompt']['args']) {
    if (!this.state.sessions.some(({ id }) => id === sessionId)) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    if (prompt !== null && !this.running.has(sessionId)) throw new YokaiError('CANCELLED', 'The turn already ended. Send the message now.');
    this.update(sessionId, (current) => ({ ...current, queued: prompt ?? undefined }));
  }

  private sendQueued(sessionId: string) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const turn = session?.turns.at(-1);
    // After a stop or a failure the message stays put, for the person to decide.
    if (!session?.queued || turn?.status !== 'completed') return;
    const prompt = session.queued;
    this.update(sessionId, (current) => ({ ...current, queued: undefined }));
    try {
      this.send({ sessionId, prompt, scenario: 'reply', ...(turn.planMode && { planMode: true }) });
    } catch {
      this.update(sessionId, (current) => ({ ...current, queued: prompt }));
    }
  }

  /** Lets go of every agent session in a folder that is no longer trusted. Coming back to one asks again. */
  async releaseFolder(folder: string) {
    const held = [...this.threads].filter(([, thread]) => this.bindings.get(thread)?.roots.includes(folder));
    for (const [sessionId, thread] of held) {
      this.running.get(sessionId)?.controller.abort();
      this.threads.delete(sessionId);
      this.update(sessionId, (current) => ({ ...current, historyOnly: true, forkableTurnIds: undefined, models: undefined,
        work: settleWork(current.work), commands: undefined,
        canResume: this.resumable.has(sessionId) && isExternalAgent(current.provider) && this.external[current.provider] ? true : undefined }));
      await Promise.resolve().then(() => thread.close()).catch(() => {});
    }
  }

  send({ sessionId, prompt, scenario, attachments, planMode }: Actions['sendAgentPrompt']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'Session is unavailable.');
    if (session.worktree?.removed) throw new YokaiError('FORBIDDEN', 'Restore this thread’s worktree to go on.');
    if (session.historyOnly) throw new YokaiError('FORBIDDEN', 'Start a new thread to send a message.');
    this.requireExternalProvider(session.provider);
    if (attachments && !isExternalAgent(session.provider)) {
      throw new YokaiError('INVALID_INPUT', `${agentProviderNames[session.provider]} does not take attachments.`);
    }
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    const native = isNativeAgent(session.provider) ? this.requireNativeProvider(session.provider) : undefined;
    let thread = this.threads.get(sessionId);
    if (!thread && !isExternalAgent(session.provider)) {
      thread = this.makeThread(sessionId, session.provider, []);
      this.threads.set(sessionId, thread);
    }
    if (!thread) throw new YokaiError('NOT_FOUND', 'Session is unavailable.');
    this.startTurn(session, thread, prompt, scenario, native, undefined, attachments, planMode);
  }

  async continueFromTranscript({ sessionId, prompt, attachments, planMode }: Actions['sendAgentPrompt']['args'], prepare: (
    provider: ExternalAgentProvider, projectId?: string, standaloneRoot?: string,
  ) => Promise<string[]>, validate?: (roots: string[], projectId?: string) => Promise<void>) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (planMode && session?.provider !== 'codex') throw new YokaiError('INVALID_INPUT', 'Plan mode requires Codex.');
    if (!session || session.movedTo || (!session.historyOnly && !session.contextLimitReached) || !isExternalAgent(session.provider) || !session.turns.length) {
      throw new YokaiError('FORBIDDEN', 'This thread cannot continue from a saved transcript.');
    }
    if (this.configuring.has(sessionId) || this.running.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    this.configuring.add(sessionId);
    try {
      const { provider, projectId } = session;
      const roots = await prepare(provider, projectId, this.workspace(sessionId).standaloneRoot);
      const current = this.state.sessions.find(({ id }) => id === sessionId);
      if (!current || (!current.historyOnly && !current.contextLimitReached) || current.projectId !== projectId || current.provider !== provider) {
        throw new YokaiError('CANCELLED', 'The thread workspace or provider changed. Try again.');
      }
      const create = this.external[provider];
      if (!create) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
      const keepModel = current.contextLimitReached || current.newAgentSession;
      const thread = this.makeThread(sessionId, provider, roots, projectId, keepModel ? current.model : undefined,
        current.newAgentSession ? current.modelSettings : undefined);
      this.threads.set(sessionId, thread);
      this.watchThread(sessionId, thread);
      this.resumable.delete(sessionId);
      // The new session counts its context and cost from the start.
      this.update(sessionId, (session) => ({ ...session, usage: undefined, work: undefined }));
      if (!projectId && roots[0]) this.standaloneRoots.set(sessionId, roots[0]);
      this.startTurn(current, thread, prompt, 'reply', undefined, async (signal) => {
        if (!current.contextLimitReached) return promptWithTranscript(current.turns, prompt);
        const nextPrompt = await promptWithSummary(current.turns, prompt, create, current.model?.id,
          this.externalSummaries.get(sessionId), (summary) => {
            this.externalSummaries.set(sessionId, summary);
            this.update(sessionId, (session) => session);
          }, signal, this.helper());
        await validate?.(roots, projectId);
        if (this.external[provider] !== create || this.state.sessions.find(({ id }) => id === sessionId)?.projectId !== projectId) {
          throw new YokaiError('CANCELLED', 'The thread workspace or provider changed. Try again.');
        }
        return nextPrompt;
      }, attachments, planMode);
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  /**
   * Sends a message to an agent new to the thread together with its conversation. Older messages are summarized first,
   * and until that is done there is no turn: when it fails or is cancelled, the message has not been sent.
   */
  async sendWithConversation({ sessionId, prompt, scenario, attachments, planMode }: Actions['sendAgentPrompt']['args'],
    validate: (roots: string[], projectId?: string) => Promise<void>, signal: AbortSignal) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const thread = this.threads.get(sessionId);
    if (!session?.handoff || session.movedTo || session.historyOnly || !isExternalAgent(session.provider) || !thread) {
      throw new YokaiError('FORBIDDEN', 'The conversation cannot be included in this message.');
    }
    this.requireExternalProvider(session.provider);
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    const { provider, projectId, turns, model } = session;
    const create = this.external[provider]!;
    const mark = (state?: 'summarizing' | 'failed') => this.update(sessionId, (current) => (
      { ...current, handoff: current.handoff && { ...current.handoff, state } }));
    this.configuring.add(sessionId);
    try {
      let conversation: string;
      if (session.handoff.older) {
        mark('summarizing');
        try {
          conversation = await promptWithSummary(turns, prompt, create, model?.id, this.externalSummaries.get(sessionId),
            (summary) => { this.externalSummaries.set(sessionId, summary); }, signal, this.helper(), false);
          signal.throwIfAborted();
          mark();
        } catch (error) {
          mark(signal.aborted ? undefined : 'failed');
          throw signal.aborted ? new YokaiError('CANCELLED', 'The message was not sent.') : error;
        }
      } else conversation = promptWithTranscript(turns, prompt);
      await validate(this.bindings.get(thread)?.roots ?? [], projectId);
      signal.throwIfAborted();
      const current = this.state.sessions.find(({ id }) => id === sessionId);
      if (!current || current.projectId !== projectId || this.threads.get(sessionId) !== thread || this.external[provider] !== create) {
        throw new YokaiError('CANCELLED', 'The thread workspace or provider changed. Try again.');
      }
      this.startTurn(current, thread, prompt, scenario, undefined, undefined, attachments, planMode, conversation);
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  private startTurn(session: AgentSession, thread: AgentThread, prompt: string, scenario: Actions['sendAgentPrompt']['args']['scenario'],
    native?: NativeProvider, transcriptPrompt?: (signal: AbortSignal) => Promise<string>, attachments?: AgentAttachment[], planMode?: true, conversation?: string) {
    if (planMode && session.provider !== 'codex') throw new YokaiError('INVALID_INPUT', 'Plan mode requires Codex.');
    const sessionId = session.id;
    const startedAt = Date.now();
    // A leading slash is a command, so the agent is told with the message after it.
    const undone = prompt.startsWith('/') ? undefined : session.undone;
    const run: Run = { id: randomUUID(), controller: new AbortController(), startedTime: performance.now(), ownCalls: new Set(), conversation, undone };
    this.running.set(sessionId, run);
    this.touch(sessionId);
    this.update(sessionId, (current) => ({
      ...current, newAgentSession: undefined, handoff: undefined, modelSettings: undefined, ...(undone && { undone: undefined }),
      ...(transcriptPrompt && { forkableTurnIds: undefined, historyOnly: undefined, canResume: undefined, model: current.contextLimitReached || current.newAgentSession ? current.model : undefined, models: undefined }),
      archived: undefined,
      unread: undefined,
      title: current.turns.length === 0 ? shortThreadTitle(plainMentions(prompt) || attachments?.[0]?.name || '') || current.title : current.title,
      turns: [...current.turns, {
        id: run.id, provider: current.provider, model: transcriptPrompt && !current.contextLimitReached && !current.newAgentSession ? undefined : current.model,
        prompt, response: '', status: 'running', startedAt, ...(planMode && { planMode }), ...(conversation !== undefined && { conversationIncluded: true as const }),
        // The thread records what was attached; the files themselves only pass through.
        ...(attachments && { attachments: attachments.map(recorded) }),
        ...(isNativeAgent(current.provider) && current.newAgentSession ? { startsContext: true } : {}),
      }],
    }));
    const access: AccessLevel | undefined = this.state.sessions.find(({ id }) => id === sessionId)?.access;
    void this.execute(sessionId, thread, run, {
      prompt, scenario, ...(planMode && { planMode }), ...(access && { access }),
      ...(attachments && { attachments: attachments.flatMap((file): AgentAttachment[] => file.kind === 'image'
        ? [{ kind: file.kind, name: file.name, mimeType: file.mimeType, data: file.data },
          ...(file.element ? [{ kind: 'text' as const, name: file.name, text: file.element.note }] : [])] : [{ kind: file.kind, name: file.name, text: toldOutput(file) }]) }),
    }, native, transcriptPrompt);
  }

  setAccess({ sessionId, access }: Actions['setAgentAccess']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!session) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    if (!isExternalAgent(session.provider)) {
      throw new YokaiError('INVALID_INPUT', `${agentProviderNames[session.provider]} has no access levels.`);
    }
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    this.update(sessionId, (current) => ({ ...current, access: access === 'ask' ? undefined : access }));
  }

  async setModel({ sessionId, modelId, modelSettings }: Actions['setAgentModel']['args']) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (session) this.requireExternalProvider(session.provider);
    const thread = this.threads.get(sessionId);
    if (!thread?.setModel) throw new YokaiError('NOT_FOUND', 'This thread does not support model selection.');
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    this.configuring.add(sessionId);
    this.touch(sessionId);
    try {
      await thread.setModel(modelId, modelSettings);
      return this.state.sessions.find(({ id }) => id === sessionId)?.models ?? null;
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  /** `forget` removes the saved copy first, so a failed disk delete keeps the thread. */
  async delete(sessionId: string, forget: () => void) {
    await this.deleteMany([sessionId], forget);
  }

  /** One update to the window however many threads go. A failure keeps that thread and the ones after it. */
  async deleteMany(sessionIds: readonly string[], forget: (sessionId: string) => void) {
    const gone = new Set<string>();
    const closing: AgentThread[] = [];
    const dropped: Worktree[] = [];
    const folders: string[] = [];
    try {
      for (const sessionId of sessionIds) {
        if (!this.state.sessions.some(({ id }) => id === sessionId)) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
        if (this.running.has(sessionId)) throw new YokaiError('BUSY', 'Stop or finish the current turn before deleting this thread.');
        forget(sessionId);
        const thread = this.threads.get(sessionId);
        if (thread) closing.push(thread);
        this.threads.delete(sessionId);
        const folder = this.workspace(sessionId).standaloneRoot;
        if (folder) folders.push(folder);
        this.standaloneRoots.delete(sessionId);
        const checkout = this.checkouts.get(sessionId);
        if (checkout) dropped.push(...checkout);
        this.checkouts.delete(sessionId);
        this.folders.delete(sessionId);
        this.sites.delete(sessionId);
        this.resumable.delete(sessionId);
        this.nativeSummaries.delete(sessionId);
        this.externalSummaries.delete(sessionId);
        gone.add(sessionId);
      }
    } finally {
      if (gone.size) this.publish(this.state.sessions.filter(({ id }) => !gone.has(id)));
      // The threads are already deleted, whatever closing them says.
      await Promise.allSettled(closing.map(async (thread) => thread.close()));
      // A forked thread may still be working in the same checkout.
      const used = new Set(this.worktrees().map(({ checkout }) => checkout));
      for (const worktree of new Map(dropped.map((item) => [item.checkout, item])).values()) {
        if (!used.has(worktree.checkout)) await removeWorktree(worktree);
      }
      // A forked thread shares its source's folder.
      const shared = new Set(this.state.sessions.map(({ id }) => this.workspace(id).standaloneRoot));
      for (const folder of folders) if (!shared.has(folder)) await removeThreadFolder(folder);
      void this.pruneSnapshots();
    }
  }

  detachProject(projectId: string) {
    if (!this.state.sessions.some((session) => session.projectId === projectId)) return;
    this.publish(this.state.sessions.map((session) => {
      if (session.projectId !== projectId) return session;
      this.resumable.delete(session.id);
      this.folders.delete(session.id);
      return { ...session, projectId: undefined, canResume: undefined, forkableTurnIds: undefined, filesPane: clearWorkspacePaths(session.filesPane) };
    }));
  }

  async stopWork({ sessionId, workId }: Actions['stopAgentWork']['args']) {
    const thread = this.threads.get(sessionId);
    if (!thread?.stopWork) throw new YokaiError('NOT_FOUND', 'This task is no longer available.');
    await thread.stopWork(workId);
  }

  async steer({ sessionId, turnId, prompt }: Actions['steerAgentTurn']['args']) {
    const run = this.running.get(sessionId);
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (session) this.requireExternalProvider(session.provider);
    const turn = session?.turns.at(-1);
    if (!run?.steer || run.id !== turnId || run.controller.signal.aborted || !turn?.canSteer) {
      throw new YokaiError('CANCELLED', 'This turn cannot take instructions.');
    }
    if (run.steering || run.approval || run.question) throw new YokaiError('BUSY', 'Finish the pending request first.');
    if ((turn.steers?.length ?? 0) >= agentLimits.steers) throw new YokaiError('INVALID_INPUT', 'This turn has reached its instruction limit.');
    run.steering = run.steer(prompt).then(() => {
      this.updateTurn(sessionId, run, (current) => ({ ...current, steers: [...(current.steers ?? []), prompt] }));
    });
    try {
      await run.steering;
    } finally {
      delete run.steering;
    }
  }

  stop({ sessionId, turnId }: Actions['stopAgentTurn']['args']) {
    const run = this.running.get(sessionId);
    if (run?.id !== turnId) return;
    run.controller.abort();
  }

  answer({ sessionId, turnId, approvalId, approve, acceptEdits, note }: Actions['answerAgentApproval']['args']) {
    const run = this.running.get(sessionId);
    if (run?.id !== turnId || run.approval?.id !== approvalId || run.controller.signal.aborted) {
      throw new YokaiError('NOT_FOUND', 'This approval is no longer pending.');
    }
    if (acceptEdits) {
      if (!approve || !run.approval.allowsEdits) throw new YokaiError('INVALID_INPUT', 'This request cannot change the access level.');
      this.update(sessionId, (current) => ({ ...current, access: 'edit' }));
    }
    if (note) {
      if (approve || !run.approval.plan) throw new YokaiError('INVALID_INPUT', 'Only a plan can be answered with changes.');
      const { steers } = this.state.sessions.find(({ id }) => id === sessionId)!.turns.at(-1)!;
      if ((steers?.length ?? 0) >= agentLimits.steers) throw new YokaiError('INVALID_INPUT', 'This turn has reached its instruction limit.');
      this.updateTurn(sessionId, run, (turn) => ({ ...turn, steers: [...(turn.steers ?? []), note] }));
      return run.approval.finish({ note });
    }
    run.approval.finish(approve ? 'approved' : 'denied');
  }

  /** Not awaited: the agent may take nothing until it has the answer to its plan. */
  private followUp(sessionId: string, run: Run, note: string) {
    const steer = run.steer ? run.steer(note) : Promise.reject(new YokaiError('CANCELLED', 'This turn cannot take instructions.'));
    const sent = steer.catch(() => {
      if (run.controller.signal.aborted) return;
      this.updateTurn(sessionId, run, (turn) => ({ ...turn, steers: turn.steers?.filter((text) => text !== note) }));
      this.update(sessionId, (current) => ({ ...current,
        queued: (current.queued ? `${current.queued}\n\n${note}` : note).slice(0, agentLimits.prompt) }));
    }).finally(() => { if (run.steering === sent) delete run.steering; });
    run.steering = sent;
  }

  answerQuestion({ sessionId, turnId, questionId, answers }: Actions['answerAgentQuestion']['args']) {
    const run = this.running.get(sessionId);
    if (run?.id !== turnId || run.question?.id !== questionId || run.controller.signal.aborted) {
      throw new YokaiError('NOT_FOUND', 'This question is no longer pending.');
    }
    if (answers && !answersFit(run.question.questions, answers)) {
      throw new YokaiError('INVALID_INPUT', 'Answer each required question with one of its choices.');
    }
    run.question.finish(answers);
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
      ...runs.flatMap(({ preparing }) => preparing ? [preparing] : []),
      ...this.titleRequests.values(),
      ...[...this.threads.values()].map(async (thread) => thread.close()),
    ]);
  }

  /** Keeps the order of `threads` from least to most recently used. */
  private touch(sessionId: string) {
    const thread = this.threads.get(sessionId);
    if (!thread) return;
    this.threads.delete(sessionId);
    this.threads.set(sessionId, thread);
  }

  /**
   * Closes the least recently used agent sessions past the limit. Only one that can be reconnected
   * and has nothing under way goes; it resumes when its thread is opened again.
   */
  private closeIdle(keep: string) {
    let excess = this.threads.size - liveThreadLimit;
    for (const sessionId of [...this.threads.keys()]) {
      if (excess <= 0) return;
      if (sessionId !== keep && this.retire(sessionId)) excess--;
    }
  }

  /**
   * Agents read their tools as they start, so their sessions are closed for the next ones to read them again.
   * The open thread reconnects at once. A busy one is closed when its turn ends.
   */
  reloadTools() {
    for (const sessionId of [...this.threads.keys()]) if (!this.retire(sessionId)) this.outdated.add(sessionId);
  }

  private retire(sessionId: string) {
    const thread = this.threads.get(sessionId);
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!thread || !session || !isExternalAgent(session.provider) || !this.external[session.provider] ||
      !this.resumable.has(sessionId) || this.running.has(sessionId) || this.configuring.has(sessionId) ||
      // Reconnecting would leave Plan or Q&A mode, and start a full history over.
      session.models?.planMode || session.models?.askMode || session.contextLimitReached ||
      session.work?.some(({ status }) => status === 'running' || status === 'paused' || status === 'stopping')) return false;
    this.threads.delete(sessionId);
    this.outdated.delete(sessionId);
    this.update(sessionId, (current) => ({ ...current, historyOnly: true, canResume: true,
      forkableTurnIds: undefined, models: undefined, work: settleWork(current.work), commands: undefined }));
    void Promise.resolve().then(() => thread.close()).catch(() => {});
    return true;
  }

  private publish(sessions: AgentSession[]) {
    this.state = { ...this.state, revision: this.state.revision + 1, sessions };
    this.changed(this.state);
  }

  private requireExternalProvider(provider: AgentProvider) {
    if (isExternalAgent(provider) && !this.external[provider]) {
      throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
    }
  }

  private requireNativeProvider(provider: NativeAgentProvider) {
    const configured = this.native[provider];
    if (!configured) throw new YokaiError('NOT_FOUND', `No ${agentProviderNames[provider]} model is configured.`);
    return configured;
  }

  private makeThread(id: string, provider: AgentProvider, roots: string[], projectId?: string, model?: AgentModel, modelSettings?: AgentModelSettings) {
    if (provider === 'mock') return this.mock();
    if (isNativeAgent(provider)) {
      const configured = this.requireNativeProvider(provider);
      return configured.create(() => {
        const turns = this.state.sessions.find((session) => session.id === id)?.turns ?? [];
        return turns.at(-1)?.startsContext ? [] : turns.slice(0, -1);
      }, {
        read: () => this.nativeSummaries.get(id),
        write: (summary) => this.nativeSummaries.set(id, summary),
      }, () => this.helper(), { project: projectId, thread: id });
    }
    const [workspace, ...additionalRoots] = roots;
    const create = this.external[provider];
    if (!create || !workspace) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} and a workspace are required.`);
    const thread = create(workspace, additionalRoots, (models) => {
      if (this.threads.get(id) !== thread) return;
      const reportedModel = models?.options.find((option) => option.id === models.current);
      const run = this.running.get(id);
      this.update(id, (session) => ({
        ...session, models, model: reportedModel ?? session.model,
        turns: run && reportedModel ? session.turns.map((turn) =>
          turn.id === run.id && !turn.response ? { ...turn, model: reportedModel } : turn) : session.turns,
      }));
    }, model?.id, undefined, modelSettings, { project: projectId, thread: id });
    this.bindings.set(thread, { roots, projectId });
    return thread;
  }

  private watchCommands(sessionId: string, thread?: AgentThread) {
    thread?.watchCommands?.((commands) => {
      if (this.threads.get(sessionId) !== thread) return;
      this.update(sessionId, (session) => ({ ...session, commands }));
    });
  }

  private watchThread(sessionId: string, thread?: AgentThread) {
    thread?.watchWork?.((work) => {
      if (this.threads.get(sessionId) !== thread) return;
      this.update(sessionId, (session) => ({ ...session, work }));
    });
    thread?.watchUsage?.((usage) => {
      if (this.threads.get(sessionId) !== thread) return;
      // Reports sent while a reply streams carry no cost.
      this.update(sessionId, (session) => ({ ...session, usage: { ...usage, cost: usage.cost ?? session.usage?.cost } }));
    });
    thread?.watchLimits?.((reported) => {
      const provider = this.threads.get(sessionId) === thread && this.state.sessions.find(({ id }) => id === sessionId)?.provider;
      if (provider !== 'claude' && provider !== 'codex') return;
      const known = this.state.limits?.[provider];
      const next = { ...known, ...reported };
      if (isDeepStrictEqual(known, next)) return;
      this.state = { ...this.state, limits: { ...this.state.limits, [provider]: next } };
      this.publish(this.state.sessions);
    });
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

  /** The browser for one turn. The sites it may use are the thread's, and last until Yokai quits. */
  private turnBrowser(sessionId: string, run: Run): TurnBrowser | undefined {
    const { browse } = this;
    const provider = this.state.sessions.find(({ id }) => id === sessionId)?.provider;
    if (!browse || !provider || !isExternalAgent(provider)) return undefined;
    return {
      refused: new Set(),
      act: async (action, signal) => {
        run.browsed = true;
        const end = () => { void browse({ kind: 'end', sessionId }).catch(() => {}); };
        signal.addEventListener('abort', end, { once: true });
        try {
          const sites = this.approves(sessionId, run, 'site') ? 'any' as const : [...this.sites.get(sessionId) ?? []];
          const result = await browse({ kind: 'act', sessionId, provider, action, sites });
          if ('slot' in result && result.slot && !signal.aborted) this.showPage(sessionId, result.slot, action.type === 'open');
          return result;
        } finally {
          signal.removeEventListener('abort', end);
        }
      },
      allow: (url) => {
        this.sites.set(sessionId, new Set([...this.sites.get(sessionId) ?? [], ...sitesAllowedBy(url)]));
      },
    };
  }

  private turnDevServer(sessionId: string): TurnDevServer | undefined {
    const { devServers } = this;
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    if (!devServers || !session?.projectId || !isExternalAgent(session.provider)) return undefined;
    return { read: () => devServers.read(sessionId), start: (command, signal) => devServers.start(sessionId, command, signal) };
  }

  private turnThreads(sessionId: string): TurnThreads | undefined {
    const { searchThreads } = this;
    const own = () => this.state.sessions.find(({ id }) => id === sessionId);
    const session = own();
    if (!searchThreads || !session?.projectId || !isExternalAgent(session.provider)) return undefined;
    return {
      own: sessionId,
      // The project is read each time, as it can be removed during the turn.
      others: () => {
        const projectId = own()?.projectId;
        return projectId ? this.state.sessions.filter((other) => other.projectId === projectId && other.id !== sessionId) : [];
      },
      search: (query) => {
        const projectId = own()?.projectId;
        return projectId ? searchThreads(query, { projectId, except: sessionId }) : [];
      },
    };
  }

  /** Gives the agent's page a tab, and brings it forward when it was just opened. */
  private showPage(sessionId: string, slot: WorkspaceBrowserTab, opened: boolean) {
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const tabs = openPaneTabs(session?.filesPane);
    if (!session || (!opened && tabs.includes(slot))) return;
    this.setWorkspaceFilesState({ sessionId, open: true, tab: slot, ...(!tabs.includes(slot) && { tabs: [...tabs, slot] }) });
  }

  private async execute(sessionId: string, thread: AgentThread, run: Run, input: Parameters<AgentThread['run']>[0],
    native?: NativeProvider, transcriptPrompt?: (signal: AbortSignal) => Promise<string>) {
    const { signal } = run.controller;
    const roots = this.bindings.get(thread)?.roots ?? [];
    let remaining: number = agentLimits.response;
    let truncated = false;
    try {
      if (transcriptPrompt) {
        run.preparing = transcriptPrompt(signal);
        input = { ...input, prompt: await run.preparing };
        delete run.preparing;
        signal.throwIfAborted();
      }
      if (run.conversation !== undefined) input = { ...input, prompt: run.conversation };
      if (run.undone) input = { ...input, prompt: withUndone(input.prompt, run.undone) };
      const instructions = instructionsText(this.preferences());
      // A local model is given the saved turns without them, so it needs them each time. A leading slash is a command.
      if (instructions && !input.prompt.startsWith('/') && (native || this.instructed.get(thread) !== instructions)) {
        input = { ...input, prompt: withInstructions(input.prompt, instructions) };
        this.instructed.set(thread, instructions);
      }
      const copied = this.snapshots && roots.length > 0 && !native && await this.copyFiles(this.snapshots, sessionId, run, roots);
      await thread.run(input, {
        signal,
        browser: this.turnBrowser(sessionId, run),
        devServer: this.turnDevServer(sessionId),
        threads: this.turnThreads(sessionId),
        recordTurnId: (id) => { run.remoteTurnId = id; },
        enableSteering: (steer) => {
          run.steer = steer;
          this.updateTurn(sessionId, run, (turn) => ({ ...turn, canSteer: true }));
        },
        approves: (subject) => this.approves(sessionId, run, subject),
        requestApproval: (description, details, approvalSignal, subject, view) =>
          this.requestApproval(sessionId, run, description, details, approvalSignal, subject, view),
        followUp: (note) => this.followUp(sessionId, run, note),
        requestAnswers: (questions, intro, questionSignal) => this.requestAnswers(sessionId, run, questions, intro, questionSignal),
        emitNotice: (text, title) => {
          const body = text.slice(0, agentActivityLimits.notice);
          if (signal.aborted || !body) return;
          const notice = title ? { title: title.slice(0, agentActivityLimits.label), text: body } : body;
          this.updateTurn(sessionId, run, (turn) => ({ ...turn, notices: [...(turn.notices ?? []), notice].slice(-agentActivityLimits.notices) }));
        },
        emitThought: (chunk) => {
          if (signal.aborted || !chunk) return;
          this.updateTurn(sessionId, run, (turn) => withThought(turn, chunk));
        },
        emitProposedPlan: (proposedPlan) => {
          if (!signal.aborted) this.updateTurn(sessionId, run, (turn) => ({ ...turn, proposedPlan }));
        },
        emitTurnDiff: (turnDiff) => {
          if (!signal.aborted) this.updateTurn(sessionId, run, (turn) => ({ ...turn, turnDiff }));
        },
        emitVisual: (visual) => {
          let added = false;
          if (!signal.aborted) this.updateTurn(sessionId, run, (turn) => {
            if ((turn.visuals?.length ?? 0) >= visualLimits.perTurn) return turn;
            added = true;
            return { ...turn, visuals: [...turn.visuals ?? [], { id: randomUUID(), ...visual, responseOffset: turn.response.length }] };
          });
          return added;
        },
        emitImage: (image) => {
          if (signal.aborted) return;
          this.updateTurn(sessionId, run, (turn) => turn.images?.includes(image) || (turn.images?.length ?? 0) >= agentActivityLimits.images
            ? turn : { ...turn, images: [...turn.images ?? [], image] });
        },
        emitPlan: (plan) => {
          if (!signal.aborted) this.updateTurn(sessionId, run, (turn) => ({ ...turn, plan }));
        },
        emitTool: (update) => {
          if (signal.aborted) return;
          // These report themselves, in the person's words.
          if (run.ownCalls.has(update.id)) return;
          if (namesOwnCall(update)) return void run.ownCalls.add(update.id);
          this.updateTurn(sessionId, run, (turn) => withTool(turn, update, roots));
        },
        emitText: (chunk) => {
          if (signal.aborted || truncated || !chunk) return;
          truncated = chunk.length > remaining;
          const text = chunk.slice(0, remaining);
          remaining -= text.length;
          this.updateTurn(sessionId, run, (turn) => ({
            ...turn, response: turn.response + text, responseTruncated: truncated,
          }));
        },
      }).finally(async () => {
        delete run.steer;
        // A steer acknowledgement may follow the last update of the original prompt.
        await run.steering?.catch(() => {});
        // Nobody waits for this copy: an undo and the next turn each take their turn at the folder after it.
        if (copied) void this.snapshots?.after(roots, run.id).then((changed) => {
          if (!changed) this.update(sessionId, (current) => ({ ...current,
            turns: current.turns.map((turn) => turn.id === run.id ? { ...turn, snapshot: undefined } : turn) }));
        });
      });
      signal.throwIfAborted();
      const remoteId = thread.resumableSession?.();
      const binding = this.bindings.get(thread);
      const current = this.state.sessions.find(({ id }) => id === sessionId);
      if (remoteId && binding && current && binding.projectId === current.projectId) {
        const previous = this.resumable.get(sessionId);
        const turnIds = thread.fork && run.remoteTurnId
          ? { ...(previous?.sessionId === remoteId && previous.turnIds), [run.id]: run.remoteTurnId } : undefined;
        this.resumable.set(sessionId, { sessionId: remoteId, roots: binding.roots, ...(turnIds && { turnIds }) });
        if (turnIds) this.update(sessionId, (session) => ({ ...session, forkableTurnIds: Object.keys(turnIds) }));
      }
      if (current?.contextLimitReached) this.update(sessionId, (session) => ({ ...session, contextLimitReached: undefined }));
      run.approval?.finish('cancelled');
      this.updateTurn(sessionId, run, (turn) => ({
        ...turn, canSteer: undefined, status: 'completed', elapsedMs: Math.round(performance.now() - run.startedTime), toolCalls: settleTools(turn.toolCalls),
      }));
      this.update(sessionId, (session) => ({ ...session, unread: true }));
      const firstReply = current?.turns.find((turn) => (turn.response.trim() || turn.proposedPlan?.text.trim()) && (turn.status === 'completed' || turn.id === run.id));
      if (!transcriptPrompt && current && firstReply?.id === run.id && (!isNativeAgent(current.provider) || this.native[current.provider] === native)) {
        this.generateTitle(current, firstReply);
      }
    } catch (error) {
      run.approval?.finish('cancelled');
      const contextOverflow = !native && !signal.aborted && error instanceof ContextWindowError;
      if ((transcriptPrompt || contextOverflow) && this.running.get(sessionId) === run && this.threads.get(sessionId) === thread) {
        if (contextOverflow) this.resumable.delete(sessionId);
        this.threads.delete(sessionId);
        void Promise.resolve().then(() => thread.close()).catch(() => {});
        this.update(sessionId, (current) => {
          const contextLimitReached = contextOverflow ? true as const : current.contextLimitReached;
          return { ...current, contextLimitReached, historyOnly: contextLimitReached ? undefined : true,
            canResume: undefined, forkableTurnIds: undefined, models: undefined, work: settleWork(current.work), commands: undefined };
        });
      }
      this.updateTurn(sessionId, run, (turn) => {
        const settled = { ...turn, canSteer: undefined, toolCalls: settleTools(turn.toolCalls), elapsedMs: Math.round(performance.now() - run.startedTime) };
        return signal.aborted || (error instanceof YokaiError && error.code === 'CANCELLED')
          ? { ...settled, status: 'stopped' }
          : { ...settled, status: 'failed', error: problem(error, { code: 'INTERNAL', message: 'Agent response failed.' }).message.slice(0, 256) };
      });
      // An agent that failed before it answered may not have the conversation, so it is offered again.
      if (run.conversation !== undefined && !signal.aborted) this.update(sessionId, (current) => {
        const turn = current.turns.at(-1);
        return turn?.id === run.id && turn.status === 'failed' && !turn.response && !turn.toolCalls?.length && !current.historyOnly && !current.contextLimitReached
          ? { ...current, handoff: conversationHandoff(current.turns) } : current;
      });
    } finally {
      if (run.browsed) void this.browse?.({ kind: 'end', sessionId }).catch(() => {});
      this.running.delete(sessionId);
      if (native && this.threads.get(sessionId) === thread) this.threads.delete(sessionId);
      this.sendQueued(sessionId);
      if (this.outdated.has(sessionId)) this.retire(sessionId);
      this.closeIdle(sessionId);
    }
  }

  /** Copies the files the agent may change, so that the turn can be undone. */
  private async copyFiles(snapshots: Pick<FileSnapshots, 'before'>, sessionId: string, run: Run, roots: readonly string[]) {
    const copied = await snapshots.before(roots, run.id, run.controller.signal);
    this.updateTurn(sessionId, run, (turn) => ({ ...turn, snapshot: copied ? 'saved' : 'missing' }));
    return copied;
  }

  /** Changes a thread's files while no turn can start in it. */
  async whileIdle<T>(sessionId: string, work: () => Promise<T>) {
    if (this.running.has(sessionId) || this.configuring.has(sessionId)) throw new YokaiError('BUSY', 'The thread is busy.');
    this.configuring.add(sessionId);
    try {
      return await work();
    } finally {
      this.configuring.delete(sessionId);
    }
  }

  /** Records an undo, or that the last one was redone. */
  setUndone(sessionId: string, undone: AgentSession['undone']) {
    this.update(sessionId, (current) => {
      const marks = undone ?? current.undone;
      return { ...current, undone, turns: current.turns.map((turn) => {
        const paths = marks?.turns.find(({ id }) => id === turn.id)?.paths;
        if (!paths) return turn;
        const next = undone ? [...turn.undone ?? [], ...paths] : turn.undone?.filter((name) => !paths.includes(name));
        return { ...turn, undone: next?.length ? next : undefined };
      }) };
    });
  }

  /** Lets go of the copies of files that belong to no thread any more. */
  async pruneSnapshots() {
    await this.snapshots?.prune(() => ({
      sessions: new Set(this.state.sessions.map(({ id }) => id)),
      turns: new Set(this.state.sessions.flatMap(({ turns }) => turns.map(({ id }) => id))),
    }));
  }

  /** The local model chosen for titles and summaries, while it is configured. */
  private helper() {
    const { helperModel } = this.preferences();
    return helperModel === 'thread' ? undefined : this.native[helperModel]?.generateTitle;
  }

  private generateTitle(session: AgentSession, turn: AgentTurn) {
    if (this.preferences().threadTitles === 'prompt') return;
    const provider = session.provider;
    const model = session.models?.current ?? session.model?.id;
    const helper = this.helper();
    const external = !helper && isExternalAgent(provider) ? this.external[provider] : undefined;
    const native = helper ?? (isNativeAgent(provider) ? this.native[provider]?.generateTitle : undefined);
    if (!external && !native) return;

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(threadTitleTimeoutMs)]);
    const prompt = threadTitlePrompt(turn);
    const request = (async () => {
      try {
        const output = external ? await externalThreadTitle(external, model, prompt, signal) : await native?.(prompt, signal);
        const title = readThreadTitle(output);
        // A name the person gave meanwhile stays.
        if (!signal.aborted && title) this.update(session.id, (current) => current.title === session.title ? { ...current, title } : current);
      } catch {
        // The prompt excerpt remains usable when a provider cannot generate a title.
      }
    })().finally(() => this.titleRequests.delete(controller));
    this.titleRequests.set(controller, request);
  }

  private async requestAnswers(sessionId: string, run: Run, questions: AgentQuestion[], intro?: string, questionSignal?: AbortSignal) {
    const signal = questionSignal ? AbortSignal.any([run.controller.signal, questionSignal]) : run.controller.signal;
    signal.throwIfAborted();
    if (run.approval || run.question) throw new YokaiError('BUSY', 'The thread is already waiting for you.');
    const id = randomUUID();
    const request = { id, intro, questions };
    return new Promise<AgentAnswer[] | 'skipped' | 'cancelled'>((resolve) => {
      const settle = (status: AgentQuestionRequest['status'], answers?: AgentAnswer[]) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        delete run.question;
        this.updateTurn(sessionId, run, (turn) => ({
          ...turn, questions: turn.questions?.map((item) => item.id === id ? { ...request, answers, status } : item),
        }));
        resolve(status === 'answered' ? answers! : status === 'skipped' ? 'skipped' : 'cancelled');
      };
      const cancel = () => settle('cancelled');
      const timeout = setTimeout(() => settle('expired'), this.preferences().approvalMinutes * 60_000);
      signal.addEventListener('abort', cancel, { once: true });
      run.question = { id, questions, finish: (answers) => settle(answers ? 'answered' : 'skipped', answers ?? undefined) };
      this.updateTurn(sessionId, run, (turn) => ({
        ...turn, questions: [...(turn.questions ?? []), { ...request, status: 'pending' as const }].slice(-agentActivityLimits.questions),
      }));
    });
  }

  /** The one place that decides what a level approves. */
  private approves(sessionId: string, run: Run, subject?: ApprovalSubject, level?: AccessLevel) {
    if (this.running.get(sessionId) !== run || run.controller.signal.aborted) return false;
    const session = this.state.sessions.find(({ id }) => id === sessionId);
    const thread = this.threads.get(sessionId);
    // While planning, nothing is approved for the person.
    const access = level ?? session?.access;
    if (!access || !session || !thread || session.models?.planMode || session.models?.askMode || session.turns.at(-1)?.planMode) return false;
    if (session.models?.asksAt?.includes(access)) return false;
    return approvesWithoutAsking(access, subject, this.bindings.get(thread)?.roots ?? []);
  }

  private async requestApproval(sessionId: string, run: Run, description: string, details?: string, approvalSignal?: AbortSignal,
    subject?: ApprovalSubject, view?: ApprovalView) {
    const signal = approvalSignal ? AbortSignal.any([run.controller.signal, approvalSignal]) : run.controller.signal;
    signal.throwIfAborted();
    if (this.approves(sessionId, run, subject)) return 'approved';
    const kind = subject === 'plan' || subject === 'site' ? subject : undefined;
    if (run.approval || run.question) throw new YokaiError('BUSY', 'The thread is already waiting for you.');
    const id = randomUUID();
    const session = this.state.sessions.find((item) => item.id === sessionId);
    const thread = this.threads.get(sessionId);
    // Only a thread at Ask has something to gain from Accept edits.
    const allowsEdits = session && !session.access && isExternalAgent(session.provider) &&
      this.approves(sessionId, run, subject, 'edit') ? true as const : undefined;
    const request = { id, description, details, kind, allowsEdits,
      view: kind === 'plan' ? undefined : shownView(view, thread && this.bindings.get(thread)?.roots[0]) };
    const decision = await new Promise<ApprovalDecision>((resolve) => {
      const finish = (outcome: ApprovalDecision) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        delete run.approval;
        this.updateTurn(sessionId, run, (turn) => ({ ...turn, approval: { ...request, status: typeof outcome === 'object' ? 'denied' : outcome } }));
        resolve(outcome);
      };
      const cancel = () => finish('cancelled');
      const timeout = setTimeout(() => finish('expired'), this.preferences().approvalMinutes * 60_000);
      signal.addEventListener('abort', cancel, { once: true });
      run.approval = { id, plan: kind === 'plan', allowsEdits, finish };
      this.updateTurn(sessionId, run, (turn) => ({
        ...turn,
        earlierApprovals: turn.approval
          ? [...(turn.earlierApprovals ?? []), turn.approval].slice(-(agentActivityLimits.approvals - 1)) : undefined,
        approval: { ...request, status: 'pending' },
      }));
    });
    if (decision === 'cancelled') throw new YokaiError('CANCELLED', 'Approval was cancelled.');
    return decision;
  }
}
