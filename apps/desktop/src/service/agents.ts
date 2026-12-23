/** The live threads, and what they do outside the window: history, notifications, desktop state. */
import { mockAgent } from '../agents/mock-adapter';
import { createAgentFeed } from '../agents/agent-feed';
import { AgentSessions } from '../agents/sessions';
import { AgentHistory } from '../agents/history';
import type { AgentSession } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { needingAnswer, notices, running } from '../agents/attention';
import type { Notice } from '../agents/attention';
import { desktopLimits } from '../config/constants';
import { agentChanged } from '@yokai/workbench-contract/channels';
import { log, preferences, storage } from './runtime';
import { publish, requireHost } from './host';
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

export const agentFeed = createAgentFeed((update) => publish.event(agentChanged, update), desktopLimits.agentUpdateDelayMs);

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
  }, preferences.get);
}

/** What the badge, keeping awake and the quit question depend on. */
export function desktopState(sessions: readonly AgentSession[] = agents?.snapshot().sessions ?? []): DesktopState {
  return { preferences: preferences.get(), running: running(sessions), needingAnswer: needingAnswer(sessions) };
}

export async function showNotification(title: string, body: string, onlyUnfocused = false) {
  return requireHost().host.notify({ title, body, silent: !preferences.get().notifySound, onlyUnfocused });
}

const noticeText: Record<Notice['kind'], string> = {
  done: 'The agent finished.', failed: 'The turn failed.', ask: 'The agent needs your answer.',
};

function react(sessions: AgentSession[]) {
  if (sessions === seen) return;
  const fresh = notices(seen, sessions);
  seen = sessions;
  publish.desktop(desktopState(sessions));
  const { notifyDone, notifyAsk } = preferences.get();
  for (const notice of fresh) {
    if (notice.kind === 'failed') log('An agent turn failed.');
    const when = notice.kind === 'ask' ? notifyAsk : notifyDone;
    if (when === 'never') continue;
    // With no window there is nobody to tell.
    void showNotification(notice.title, noticeText[notice.kind], when === 'unfocused').catch(() => {});
  }
}

export function applyPreferences() {
  publish.desktop(desktopState());
}
