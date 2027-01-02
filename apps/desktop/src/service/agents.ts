/** The live threads, and what they do outside the window: history, notifications, desktop state. */
import { terminalOutput } from '@yokai/workbench-contract/channels';
import { mockAgent } from '../agents/mock-adapter';
import { createAgentFeed } from '../agents/agent-feed';
import { AgentSessions } from '../agents/sessions';
import { AgentHistory } from '../agents/history';
import { YokaiError } from '@yokai/workbench-contract';
import type { AgentSession } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { needingAnswer, notices, running } from '../agents/attention';
import type { Notice } from '../agents/attention';
import { desktopLimits } from '../config/constants';
import { agentChanged } from '@yokai/workbench-contract/channels';
import { machines, remote, machineThreads } from './remote-access';
import { Relay } from './remote/relay';
import { projectRemotes } from './project-remotes';
import { folderTrust, log, preferences, snapshots, storage } from './runtime';
import { sourceFolder } from '../projects/worktree';
import type { BrowseRequest, BrowseResult } from '../shared/browse';
import { agentDevServer } from './dev-servers';
import { desktopHost, publish, publishToWindow } from './host';
import type { DesktopState } from './host';
import { configureExternalProvider, nativeProvider } from './providers';

export let savedHistoryError: string | undefined;
export const history = new AgentHistory(storage, (message) => {
  savedHistoryError = message;
  agents?.setHistoryError(message);
});
let checkpointed: AgentSession[] | undefined;
export let agents: AgentSessions;
let seen: AgentSession[] = [];

export const agentFeed = createAgentFeed((update) => publish.event(agentChanged, update), desktopLimits.agentUpdateDelayMs,
  (view) => relay.merge(view));

/** The paired Macs' threads, among this one's. */
export const relay = new Relay({
  machines, threads: machineThreads, localProjects: projectRemotes, changed: () => agentFeed.touch(),
  output: (event) => publishToWindow(terminalOutput, event),
  confirm: async (question) => await desktopHost()?.confirm(question) ?? false,
});

/** Uses the pages in the Mac's own window, whoever started the turn. */
const browse = async (request: BrowseRequest): Promise<BrowseResult> => await desktopHost()?.browse(request)
  ?? { kind: 'failed', message: 'The browser needs Yokai’s window to be open.' };

export function createAgents(config: Awaited<ReturnType<SettingsStore['load']>>) {
  agents = new AgentSessions(mockAgent, (snapshot) => {
    if (checkpointed !== snapshot.sessions) {
      checkpointed = snapshot.sessions;
      history.checkpoint(agents.savedSessions());
    }
    agentFeed.push(snapshot);
    react(snapshot.sessions);
  }, {
    grok: configureExternalProvider('grok', config.external.grok),
    claude: configureExternalProvider('claude', config.external.claude),
    codex: configureExternalProvider('codex', config.external.codex),
    cursor: configureExternalProvider('cursor', config.external.cursor),
  }, {
    ollama: nativeProvider('ollama', config.local.ollama),
    lmstudio: nativeProvider('lmstudio', config.local.lmstudio),
  }, preferences.get, browse, snapshots, agentDevServer, (query, within) => {
    history.flush();
    return storage.searchConversations(query, within);
  });
  // A thread's checkout is trusted through the folder it was made from.
  folderTrust.standsFor = (folder) => sourceFolder(folder, agents.worktrees());
}

/** What the badge, keeping awake and the quit question depend on. */
export function desktopState(sessions: readonly AgentSession[] = agents?.snapshot().sessions ?? []): DesktopState {
  return { preferences: preferences.get(), running: running(sessions), needingAnswer: needingAnswer(sessions), remoteAccess: remote.listening() };
}

export async function showNotification(title: string, body: string, onlyUnfocused = false) {
  const host = desktopHost();
  if (!host) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  return host.notify({ title, body, silent: !preferences.get().notifySound, onlyUnfocused });
}

const noticeText: Record<Notice['kind'], string> = {
  done: 'The agent finished.', failed: 'The turn failed.', ask: 'The agent needs your answer.',
};

let watcher: ((sessions: readonly AgentSession[]) => void) | undefined;
/** Tells of every change to the threads of this Mac. */
export function watchThreads(changed: NonNullable<typeof watcher>) { watcher = changed; }

function react(sessions: AgentSession[]) {
  if (sessions === seen) return;
  watcher?.(sessions);
  const fresh = notices(seen, sessions);
  seen = sessions;
  publish.desktop(desktopState(sessions));
  const { notifyDone, notifyAsk, doNotDisturb } = preferences.get();
  for (const notice of fresh) {
    if (notice.kind === 'failed') log('An agent turn failed.');
    const when = notice.kind === 'ask' ? notifyAsk : notifyDone;
    if (when === 'never' || doNotDisturb) continue;
    // With no window there is nobody to tell.
    void showNotification(notice.title, noticeText[notice.kind], when === 'unfocused').catch(() => {});
  }
}

export function applyPreferences() {
  publish.desktop(desktopState());
}
