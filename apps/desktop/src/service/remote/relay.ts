/** The paired Macs' threads shown among this one's, and what is asked of them sent there. */
import { terminalLimits, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentSessionView, AgentView, Confirmation, ProjectRemote, TerminalOutput } from '@yokai/workbench-contract';
import { nextFilesPane } from '../../agents/files-pane';
import { repositoryKey } from '../../projects/project-remote';
import type { IpcHandlers } from '../receive';
import { MachineLink } from './link';
import type { Machines } from './machines';
import type { SavedThread, SavedThreads, ThreadList } from './saved-threads';

/** What a thread on another Mac can be asked for. The rest stays there for now. */
const forwarded = new Set<keyof Actions>([
  'sendAgentPrompt', 'stopAgentTurn', 'steerAgentTurn', 'queueAgentPrompt', 'answerAgentApproval', 'answerAgentQuestion',
  'setAgentAccess', 'setAgentModel', 'switchAgent', 'resumeAgentSession', 'deleteAgentSession', 'updateAgentSession',
  'previewThreadMove', 'readTurnDetails', 'readTurnImage', 'readTurnVisual', 'readReplyImage', 'setActivityDisclosure', 'stopAgentWork', 'previewAgentModel',
  'readActivityFile', 'setActivityDiffContext', 'setActivityDiffPosition',
  'listWorkspaceDirectory', 'readWorkspaceFile', 'searchWorkspaceFiles', 'readWorkspaceChanges',
  'readRepositories', 'readGitBranches', 'readGitHistory', 'readGitCommit', 'runGitAction', 'writeCommitMessage',
  'readThreadWorktree', 'removeWorktree', 'restoreWorktree',
  'openTerminal', 'writeTerminal', 'resizeTerminal', 'clearTerminal', 'closeTerminal', 'forkAgentSession',
  'previewUndo', 'undoTurns', 'redoTurns',
]);
/** Asked for a thread that does not exist yet, so the machine is named. */
const byMachine = new Set<keyof Actions>(['createAgentSession', 'listAgentModels', 'previewAgentModel']);

interface Connected {
  link: MachineLink;
  name: string;
  /** The other Mac's project IDs, by this one's. */
  projects: Map<string, string>;
  matching?: Promise<void>;
  /** Project IDs seen in threads and already looked for. */
  seen: Set<string>;
  /** The threads as last listed, shown until the other Mac answers. */
  saved: AgentSessionView[];
  tagged: WeakMap<AgentSessionView, { key: string; view: AgentSessionView }>;
}

export type MoveSide = Pick<IpcHandlers, 'exportThread' | 'importThread' | 'settleMovedThread' | 'deleteAgentSession'>;

export class Relay {
  #connected = new Map<string, Connected>();
  /** Goes up with every change, so that a merged view does too. */
  #version = 0;
  #syncing: Promise<unknown> = Promise.resolve();
  /** The side pane of each thread on another Mac, as this window left it. Kept until Yokai quits. */
  #panes = new Map<string, NonNullable<AgentSessionView['filesPane']>>();
  /** Requests under way on another Mac, so that cancelling one reaches it. */
  #requests = new Map<string, MachineLink>();
  /** The last thing asked of each terminal on another Mac. */
  #asked = new Map<string, Promise<unknown>>();
  /** Typing that waits for that, to go as one. */
  #typed = new Map<string, { data: string; sent: Promise<null> }>();

  constructor(private readonly options: {
    machines: Machines;
    localProjects(): Promise<ProjectRemote[]>;
    confirm(question: Confirmation): Promise<boolean>;
    changed(): void;
    threads?: ThreadList;
    output?(event: TerminalOutput): void;
    retryMs?: number;
  }) {
    options.machines.changed = () => { void this.sync(); };
  }

  /** The threads of its own that a paired Mac has, or had when it last answered. */
  #threads({ link, saved }: Connected) {
    // A thread it relays from a third Mac is not passed on.
    return link.view?.sessions.filter(({ machine }) => !machine) ?? saved;
  }

  /** The project here of a thread there. Until the projects are matched, the one it was listed under. */
  #project(entry: Connected, session: AgentSessionView) {
    if (!entry.link.view) return session.projectId;
    const matched = session.projectId && [...entry.projects].find(([, theirs]) => theirs === session.projectId)?.[0];
    return matched || entry.saved.find(({ id }) => id === session.id)?.projectId;
  }

  #save() {
    const { threads, machines } = this.options;
    if (!threads) return;
    const next: SavedThreads = {};
    for (const { id } of machines.list()) {
      const entry = this.#connected.get(id);
      // One that has not answered, or whose token could not be read, keeps what was saved.
      const rows = entry?.link.view ? this.#threads(entry).map((session): SavedThread => ({
        id: session.id, title: session.title, provider: session.provider, projectId: this.#project(entry, session),
        pinned: session.pinned, archived: session.archived, unread: session.unread, movedTo: session.movedTo,
      })) : threads.saved[id];
      if (rows) next[id] = rows;
    }
    Object.assign(threads.saved, next);
    for (const id of Object.keys(threads.saved)) if (!next[id]) delete threads.saved[id];
    void threads.write(next);
  }

  #changed = () => {
    this.#save();
    this.#version++;
    this.options.changed();
  };

  /** Connects the machines that are paired and drops the ones that are not. */
  sync() {
    const run = async () => {
      const paired = this.options.machines.list();
      for (const [id, { link }] of this.#connected) {
        if (paired.some((machine) => machine.id === id)) continue;
        link.close();
        this.#connected.delete(id);
      }
      for (const machine of paired) {
        if (this.#connected.has(machine.id)) continue;
        const token = await this.options.machines.token(machine.id);
        if (!token) continue;
        const link = new MachineLink(machine, token, {
          retryMs: this.options.retryMs,
          changed: () => { const entry = this.#connected.get(machine.id); if (entry) this.#unknownProjects(entry); this.#changed(); },
          // Only of a thread of its own, so it cannot write into another's terminal.
          output: (event) => {
            if (link.view?.sessions.some(({ id, machine }) => !machine && id === event.sessionId)) this.options.output?.(event);
          },
          confirm: (question) => this.options.confirm({ ...question, title: `${machine.name}: ${question.title}`.slice(0, 120) }),
        });
        const saved = (this.options.threads?.saved[machine.id] ?? []).map((row) => ({ ...row, turns: [] }));
        this.#connected.set(machine.id, { link, name: machine.name, projects: new Map(), seen: new Set(), saved, tagged: new WeakMap() });
      }
      this.#changed();
    };
    return (this.#syncing = this.#syncing.then(run, run));
  }

  close() {
    for (const { link } of this.#connected.values()) link.close();
    this.#connected.clear();
  }

  #unknownProjects(entry: Connected) {
    const fresh = entry.link.view?.sessions.flatMap(({ projectId }) => projectId && !entry.seen.has(projectId) ? [projectId] : []) ?? [];
    if (!fresh.length) return;
    for (const id of fresh) entry.seen.add(id);
    void this.#match(entry).catch(() => {});
  }

  /** Pairs this Mac's projects with the other's by their origin. */
  #match(entry: Connected) {
    return (entry.matching ??= (async () => {
      const [mine, theirs] = await Promise.all([this.options.localProjects(), entry.link.call('listProjectRemotes', undefined)]);
      const byKey = new Map(theirs.flatMap(({ projectId, url }) => url ? [[repositoryKey(url), projectId] as const] : []));
      entry.projects = new Map(mine.flatMap(({ projectId, url }) => {
        const found = url && byKey.get(repositoryKey(url));
        return found ? [[projectId, found] as const] : [];
      }));
      this.#changed();
    })().finally(() => { entry.matching = undefined; }));
  }

  #entry(machineId: string) {
    const entry = this.#connected.get(machineId);
    if (!entry) throw new YokaiError('NOT_FOUND', 'That machine is not paired.');
    return entry;
  }

  #owner(sessionId: unknown) {
    if (typeof sessionId !== 'string') return undefined;
    return [...this.#connected.values()].find((entry) => this.#threads(entry).some(({ id }) => id === sessionId));
  }

  /** Each request has a connection of its own, so those for one terminal go one at a time, in order. */
  #inTurn<T>(terminal: string, ask: () => Promise<T>) {
    const next = (this.#asked.get(terminal) ?? Promise.resolve()).then(ask, ask);
    this.#asked.set(terminal, next);
    const done = () => { if (this.#asked.get(terminal) === next) this.#asked.delete(terminal); };
    void next.then(done, done);
    return next;
  }

  #type(link: MachineLink, args: Actions['writeTerminal']['args']) {
    const terminal = `${args.sessionId}:${args.slot}`;
    const waiting = this.#typed.get(terminal);
    if (waiting && waiting.data.length + args.data.length <= terminalLimits.input) {
      waiting.data += args.data;
      return waiting.sent;
    }
    const batch = { data: args.data, sent: Promise.resolve(null) };
    this.#typed.set(terminal, batch);
    batch.sent = this.#inTurn(terminal, () => {
      if (this.#typed.get(terminal) === batch) this.#typed.delete(terminal);
      return link.call('writeTerminal', { ...args, data: batch.data });
    });
    return batch.sent;
  }

  async project(machineId: string, projectId: string) {
    const entry = this.#entry(machineId);
    const local = (await this.options.localProjects()).find((project) => project.projectId === projectId);
    if (!local?.url) return { state: 'unmatched' as const };
    await this.#match(entry);
    return entry.projects.has(projectId) ? { state: 'found' as const }
      : { state: 'missing' as const, url: local.url, folder: `~/Developer/${repositoryKey(local.url).split('/').pop()}` };
  }

  async clone(machineId: string, projectId: string) {
    const found = await this.project(machineId, projectId);
    if (found.state !== 'missing') return found;
    await this.#entry(machineId).link.call('cloneProject', { url: found.url });
    return this.project(machineId, projectId);
  }

  merge(view: AgentView): AgentView {
    if (!this.#connected.size) return { ...view, revision: view.revision + this.#version };
    const sessions = [...view.sessions];
    const machines = [...this.#connected].map(([id, entry]) => {
      const { link, name } = entry;
      for (const session of this.#threads(entry)) {
        const projectId = this.#project(entry, session);
        const filesPane = this.#panes.get(session.id);
        const key = `${link.state} ${name} ${projectId}`;
        let tagged = entry.tagged.get(session);
        if (tagged?.key !== key || tagged.view.filesPane !== filesPane) {
          // The pane is the one left in this window, and the project ID is this Mac's.
          entry.tagged.set(session, tagged = { key, view: { ...session, filesPane, projectId, machine: { id, name, state: link.state } } });
        }
        sessions.push(tagged.view);
      }
      return {
        id, name, state: link.state, grokAvailable: Boolean(link.view?.grokAvailable), codexAvailable: Boolean(link.view?.codexAvailable),
        claudeAvailable: Boolean(link.view?.claudeAvailable), cursorAvailable: Boolean(link.view?.cursorAvailable),
        ...(link.view?.limits && { limits: link.view.limits }),
      };
    });
    return { ...view, revision: view.revision + this.#version, sessions, machines };
  }

  #side(link: MachineLink): MoveSide {
    return {
      exportThread: (args) => link.call('exportThread', args),
      importThread: (args) => link.call('importThread', args),
      settleMovedThread: (args) => link.call('settleMovedThread', args),
      deleteAgentSession: (args) => link.call('deleteAgentSession', args),
    };
  }

  /** Hands a thread and its work from one Mac to the other, then leaves the original to be read. */
  async move({ sessionId, machineId }: Actions['moveThread']['args'], here: MoveSide & { name: string }) {
    const from = this.#owner(sessionId);
    const to = machineId ? this.#entry(machineId) : undefined;
    if (Boolean(from) === Boolean(to)) throw new YokaiError('FORBIDDEN', from ? 'Move this thread to Local first.' : 'This thread is already on Local.');
    const source = from ? this.#side(from.link) : here;
    const target = to ? this.#side(to.link) : here;
    const thread = await source.exportThread({ sessionId });
    const moved = await target.importThread({ thread });
    if (!moved) return null;
    try {
      await source.settleMovedThread({ sessionId, to: to?.name ?? here.name, turns: thread.turns.length });
    } catch (error) {
      // Two copies that can both be written to would drift apart.
      await target.deleteAgentSession({ sessionId: moved }).catch(() => {});
      throw error;
    }
    await Promise.allSettled([from, to].map(async (entry) => entry?.link.refresh()));
    return moved;
  }

  /** Runs a request on another Mac, where cancelling it reaches it until it is over. */
  async #cancellable<T>(link: MachineLink, requestId: string | undefined, ask: () => Promise<T>) {
    if (!requestId) return ask();
    this.#requests.set(requestId, link);
    try {
      return await ask();
    } finally {
      this.#requests.delete(requestId);
    }
  }

  /** How to run an operation that belongs to another Mac. Undefined for one of this Mac's. */
  route<K extends keyof Actions>(action: K, args: Actions[K]['args']): (() => Promise<Actions[K]['result']>) | undefined {
    // Moving is this Mac's to arrange, wherever the thread is.
    if (action === 'moveThread') return undefined;
    const given = (args ?? {}) as { machineId?: string; sessionId?: string; requestId?: string; projectId?: string; scope?: { sessionId?: string } };
    if (given.machineId && byMachine.has(action)) {
      return async () => {
        const entry = this.#entry(given.machineId!);
        const { projectId } = given;
        let theirs: string | undefined;
        if (projectId) {
          if (!entry.projects.has(projectId)) await this.#match(entry);
          theirs = entry.projects.get(projectId);
          if (!theirs) throw new YokaiError('NOT_FOUND', `This project is not on ${entry.name}.`);
        }
        const result = await this.#cancellable(entry.link, given.requestId,
          () => entry.link.call(action, { ...given, machineId: undefined, projectId: theirs } as Actions[K]['args']));
        // The thread has to be in the view before the window goes to it.
        if (action === 'createAgentSession') await entry.link.refresh().catch(() => {});
        return result;
      };
    }
    if (action === 'cancel') {
      const { requestId } = args as Actions['cancel']['args'];
      const link = this.#requests.get(requestId);
      return link && (() => link.call(action, args));
    }
    const owner = this.#owner(given.sessionId ?? given.scope?.sessionId);
    if (!owner) return undefined;
    // Where its panes are is this window's business, so the other Mac is not told.
    if (action === 'setWorkspaceFilesState') {
      return async () => {
        const { sessionId, ...patch } = args as Actions['setWorkspaceFilesState']['args'];
        this.#panes.set(sessionId, nextFilesPane(this.#panes.get(sessionId), patch));
        this.#changed();
        return null as Actions[K]['result'];
      };
    }
    if (action === 'writeTerminal') return () => this.#type(owner.link, args as Actions['writeTerminal']['args']) as Promise<Actions[K]['result']>;
    if (action === 'resizeTerminal') {
      const { sessionId, slot } = args as Actions['resizeTerminal']['args'];
      return () => this.#inTurn(`${sessionId}:${slot}`, () => owner.link.call(action, args));
    }
    return async () => {
      if (!forwarded.has(action)) throw new YokaiError('FORBIDDEN', `That is not available for a thread on ${owner.name} yet.`);
      // It would open a browser there, where nobody is looking.
      if ((args as { action?: { type: string } }).action?.type === 'openPullRequest') {
        throw new YokaiError('FORBIDDEN', `Open the pull request on ${owner.name}.`);
      }
      const result = await this.#cancellable(owner.link, given.requestId, () => owner.link.call(action, args));
      // The new thread has to be in the view before the window goes to it.
      if (action === 'forkAgentSession') await owner.link.refresh().catch(() => {});
      return result;
    };
  }
}
