/** Starts and stops the whole backend. Loading this opens its stores, so entry.ts does it only with the profile locked. */
import { loadMcp, onMcpChange, stopMcp } from './mcp';
import path from 'node:path';
import { removeLeftoverReviews } from '../projects/review-checkout';
import { agents, createAgents, desktopState, history, savedHistoryError, relay, watchThreads } from './agents';
import { pullRequests, reviews, threadRequests } from './git-providers';
import { attachHost } from './host';
import type { DesktopState, Host } from './host';
import { launch } from './launch';
import { useLoginShell } from './login-path';
import { handlers } from './handlers';
import { createRemoteApp } from './remote/app';
import { remote } from './remote-access';
import { cancelOperations } from './operations';
import { setup, watchForUpdates } from './provider-settings';
import { folderTrust, log, preferences, projects, settings, startQuitting, storage } from './runtime';
import { terminals } from './workspaces';
import { devServers } from './dev-servers';

export { handlers } from './handlers';
export { cancelOperations };

export async function start(): Promise<DesktopState> {
  remote.app = createRemoteApp({ directory: path.resolve(launch().appFolder, '../web/dist'), handlers });
  useLoginShell(process.env);
  // Copies a quit or a crash left behind.
  void removeLeftoverReviews().catch(() => {});
  const [, providers] = await Promise.all([
    storage.initialize().catch(() => {}), settings.load(), folderTrust.load(), preferences.load(), loadMcp(),
    remote.resume().catch(() => log('Remote access could not be started.')),
  ]);
  log(`Yokai ${launch().version} started.`);
  const savedThreads = history.load();
  const savedProjects = await projects.list().catch(() => undefined);
  createAgents(providers);
  watchThreads(threadRequests.seen);
  onMcpChange(() => agents.reloadTools());
  void relay.sync().catch(() => log('Paired machines could not be reached.'));
  if (savedHistoryError) agents.setHistoryError(savedHistoryError);
  agents.restore(savedThreads, savedProjects && new Set(savedProjects.map(({ id }) => id)));
  threadRequests.tick();
  // Never when the threads could not be read, as every copy would look unused.
  if (!savedHistoryError) void agents.pruneSnapshots();
  return desktopState();
}

let detachHost: (() => void) | undefined;

export function attach(host: Host) {
  detachHost?.();
  detachHost = attachHost(host);
  startUnattended();
}

let unattended = false;

/** What waits for someone to use Yokai: a window here, or on a headless Mac, the service itself. */
export function startUnattended() {
  if (unattended) return;
  unattended = true;
  watchForUpdates();
}

export function detach() {
  detachHost?.();
  // Nobody is at the window to see the code or approve the device.
  remote.cancelPairing();
  void projects.clearDraft();
}

/** Marks the backend as closing before it first waits, so a question that ends now does not count as answered. */
export async function stop() {
  startQuitting();
  stopMcp();
  detachHost?.();
  terminals.dispose();
  const serversEnded = devServers.dispose();
  pullRequests.close();
  threadRequests.close();
  // Its agent is ended and its copy removed before the service goes, but quitting does not hang on it.
  const reviewsClosed = Promise.race([reviews.close(), new Promise((resolve) => { setTimeout(resolve, 5_000).unref(); })]);
  await Promise.allSettled([
    reviewsClosed, serversEnded, cancelOperations(true), setup.dispose().then(() => settings.flush()),
    preferences.flush(), remote.close(), relay.close(),
  ]);
  save();
}

export function save() {
  history.flush();
  storage.close();
}
