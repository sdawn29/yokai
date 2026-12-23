/** The live threads, and what they do outside the window: history, notifications, the badge. */
import { app, nativeTheme, Notification, powerSaveBlocker } from 'electron';
import { mockAgent } from '../agents/mock-adapter';
import { createAgentFeed } from '../agents/agent-feed';
import { AgentSessions } from '../agents/sessions';
import { AgentHistory } from '../agents/history';
import type { AgentSession } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { needingAnswer, notices, running } from '../agents/attention';
import type { Notice } from '../agents/attention';
import { desktopLimits, isWorkbenchDocument } from '../config/constants';
import { agentChanged } from '@yokai/workbench-contract/channels';
import { currentTheme, log, preferences, storage, window } from './runtime';
import { configureExternalProvider, nativeProvider } from './providers';

export let savedHistoryError: string | undefined;
export const history = new AgentHistory(storage, (message) => {
  savedHistoryError = message;
  agents?.setHistoryError(message);
});
let checkpointed: AgentSession[] | undefined;
export let agents: AgentSessions;

export const agentFeed = createAgentFeed((update) => {
  const contents = window?.webContents;
  if (contents && !contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(agentChanged, update);
}, desktopLimits.agentUpdateDelayMs);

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

let seen: AgentSession[] = [];
let awake: number | undefined;
let badge = 0;

/** Keeps the computer awake and the badge right while turns run. */
function showActivity(sessions: readonly AgentSession[]) {
  const { keepAwake, dockBadge } = preferences.get();
  const busy = keepAwake && running(sessions) > 0;
  if (busy && awake === undefined) awake = powerSaveBlocker.start('prevent-app-suspension');
  else if (!busy && awake !== undefined) {
    powerSaveBlocker.stop(awake);
    awake = undefined;
  }
  const count = dockBadge ? needingAnswer(sessions) : 0;
  if (count !== badge) app.setBadgeCount(badge = count);
}

export function showNotification(title: string, body: string) {
  const notification = new Notification({ title, body, silent: !preferences.get().notifySound });
  notification.on('click', () => {
    if (window?.isMinimized()) window.restore();
    window?.show();
    window?.focus();
  });
  notification.show();
}

const noticeText: Record<Notice['kind'], string> = {
  done: 'The agent finished.', failed: 'The turn failed.', ask: 'The agent needs your answer.',
};

function react(sessions: AgentSession[]) {
  if (sessions === seen) return;
  const fresh = notices(seen, sessions);
  seen = sessions;
  showActivity(sessions);
  const { notifyDone, notifyAsk } = preferences.get();
  for (const notice of fresh) {
    if (notice.kind === 'failed') log('An agent turn failed.');
    const when = notice.kind === 'ask' ? notifyAsk : notifyDone;
    if (when === 'never' || (when === 'unfocused' && window?.isFocused()) || !Notification.isSupported()) continue;
    showNotification(notice.title, noticeText[notice.kind]);
  }
}

export function applyPreferences() {
  nativeTheme.themeSource = preferences.get().theme;
  window?.setBackgroundColor(currentTheme().colors.canvas);
  if (agents) showActivity(agents.snapshot().sessions);
}
