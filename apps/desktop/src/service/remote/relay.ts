/** The paired Macs' threads shown among this one's, and what is asked of them sent there. */
import { YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentSessionView, AgentView, Confirmation, ProjectRemote } from '@yokai/workbench-contract';
import { repositoryKey } from '../../projects/project-remote';
import type { IpcHandlers } from '../receive';
import { MachineLink } from './link';
import type { Machines } from './machines';

/** What a thread on another Mac can be asked for. The rest stays there for now. */
const forwarded = new Set<keyof Actions>([
  'sendAgentPrompt', 'stopAgentTurn', 'steerAgentTurn', 'queueAgentPrompt', 'answerAgentApproval', 'answerAgentQuestion',
  'setAgentAccess', 'setAgentModel', 'switchAgent', 'resumeAgentSession', 'deleteAgentSession', 'updateAgentSession',
  'previewThreadMove', 'readTurnDetails', 'readTurnImage', 'readTurnVisual', 'readReplyImage', 'setActivityDisclosure', 'stopAgentWork', 'previewAgentModel',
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
  tagged: WeakMap<AgentSessionView, { key: string; view: AgentSessionView }>;
}

export type MoveSide = Pick<IpcHandlers, 'exportThread' | 'importThread' | 'settleMovedThread' | 'deleteAgentSession'>;

export class Relay {
  #connected = new Map<string, Connected>();
  /** Goes up with every change, so that a merged view does too. */
  #version = 0;
  #syncing: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: {
    machines: Machines;
    localProjects(): Promise<ProjectRemote[]>;
    confirm(question: Confirmation): Promise<boolean>;
    changed(): void;
    retryMs?: number;
  }) {
    options.machines.changed = () => { void this.sync(); };
  }

  #changed = () => {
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
          confirm: (question) => this.options.confirm({ ...question, title: `${machine.name}: ${question.title}`.slice(0, 120) }),
        });
        this.#connected.set(machine.id, { link, name: machine.name, projects: new Map(), seen: new Set(), tagged: new WeakMap() });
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
    return [...this.#connected.values()].find(({ link }) => link.view?.sessions.some(({ id }) => id === sessionId));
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
      const local = new Map([...entry.projects].map(([mine, theirs]) => [theirs, mine]));
      for (const session of link.view?.sessions ?? []) {
        // A thread it relays from a third Mac is not passed on.
        if (session.machine) continue;
        const projectId = session.projectId && local.get(session.projectId);
        const key = `${link.state} ${name} ${projectId}`;
        let tagged = entry.tagged.get(session);
        if (tagged?.key !== key) {
          // Its panes and its project ID mean nothing here.
          entry.tagged.set(session, tagged = { key, view: { ...session, filesPane: undefined, projectId: projectId || undefined, machine: { id, name, state: link.state } } });
        }
        sessions.push(tagged.view);
      }
      return {
        id, name, state: link.state, grokAvailable: Boolean(link.view?.grokAvailable), codexAvailable: Boolean(link.view?.codexAvailable),
        claudeAvailable: Boolean(link.view?.claudeAvailable), cursorAvailable: Boolean(link.view?.cursorAvailable),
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

  /** How to run an operation that belongs to another Mac. Undefined for one of this Mac's. */
  route<K extends keyof Actions>(action: K, args: Actions[K]['args']): (() => Promise<Actions[K]['result']>) | undefined {
    // Moving is this Mac's to arrange, wherever the thread is.
    if (action === 'moveThread') return undefined;
    const given = (args ?? {}) as { machineId?: string; sessionId?: string; projectId?: string; scope?: { sessionId?: string } };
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
        const result = await entry.link.call(action, { ...given, machineId: undefined, projectId: theirs } as Actions[K]['args']);
        // The thread has to be in the view before the window goes to it.
        if (action === 'createAgentSession') await entry.link.refresh().catch(() => {});
        return result;
      };
    }
    const owner = this.#owner(given.sessionId ?? given.scope?.sessionId);
    if (!owner) return undefined;
    // Where its panes are is this Mac's business, and they are not kept.
    if (action === 'setWorkspaceFilesState') return async () => null as Actions[K]['result'];
    return async () => {
      if (!forwarded.has(action)) throw new YokaiError('FORBIDDEN', `That is not available for a thread on ${owner.name} yet.`);
      return owner.link.call(action, args);
    };
  }
}
