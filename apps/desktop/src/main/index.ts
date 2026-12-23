// Stays first: it sets the app's name, takes the single-instance lock and tells the backend where it runs.
import { primary } from './startup';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, session } from 'electron';
import { macWindowChrome } from '@yokai/workbench-contract';
import { confirmOver } from './confirmation-view';
import { applyDesktopState, currentTheme, desktopHost } from './desktop-host';
import { attachHost, listen } from '../service/host';
import type { DesktopState } from '../service/host';
import { removeLeftoverReviews } from '../projects/review-checkout';
import { fromWorkbench } from './ipc';
import { receive } from '../service/receive';
import type { IpcHandlers } from '../service/receive';
import { isWorkbenchDocument, workbenchOrigin, workbenchUrl } from '../config/constants';
import { fullscreenChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import { folderTrust, log, preferences, projects, quitting, settings, startQuitting, storage } from '../service/runtime';
import { framePolicies, loadWorkbenchAssets } from './assets';
import { credentialPrompts, credentialWrite, manager, restoreExtensions, reviews, trust } from '../service/extensions';
import { agents, applyPreferences, createAgents, history, savedHistoryError } from '../service/agents';
import { cancelOperations } from '../service/operations';
import { terminals } from '../service/workspaces';
import { setup, watchForUpdates } from '../service/provider-settings';
import { handlers } from '../service/handlers';

const appIcon = path.join(app.getAppPath(), 'assets', 'yokai.png');

const quitQuestion = {
  title: 'Quit Yokai?', body: 'A turn is still running. Quitting stops it.', details: [], confirm: 'Quit', danger: true,
};
let quitConfirmed = false;
let askingToQuit = false;

let window: BrowserWindow | undefined;
let detachHost: (() => void) | undefined;
let desktop: DesktopState | undefined;

listen({
  event(channel, payload) {
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
    if (isWorkbenchDocument(window.webContents.getURL())) window.webContents.send(channel, payload);
  },
  desktop(state) {
    desktop = state;
    applyDesktopState(state);
  },
});

function quitNeedsAnswer() {
  return !quitConfirmed && Boolean(window) && desktop !== undefined && desktop.preferences.confirmQuit && desktop.running > 0;
}

async function askToQuit() {
  const owner = window;
  if (!owner || askingToQuit) return;
  askingToQuit = true;
  try {
    if (!await confirmOver(owner, quitQuestion, currentTheme())) return;
    quitConfirmed = true;
    app.quit();
  } finally {
    askingToQuit = false;
  }
}

async function createWindow() {
  const owner = new BrowserWindow({
    width: 1180, height: 770, minWidth: 720, minHeight: 520, backgroundColor: currentTheme().colors.canvas,
    title: 'Yokai',
    icon: appIcon,
    ...(process.platform === 'darwin' && {
      titleBarStyle: 'hidden',
      trafficLightPosition: macWindowChrome.trafficLightPosition,
    }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  window = owner;
  const detach = attachHost(desktopHost(owner));
  detachHost = detach;
  const contents = owner.webContents;
  if (process.platform === 'darwin') {
    const publishFullscreen = (fullscreen: boolean) => {
      if (!contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(fullscreenChanged, fullscreen);
    };
    contents.on('did-finish-load', () => publishFullscreen(owner.isFullScreen()));
    owner.on('enter-full-screen', () => publishFullscreen(true));
    owner.on('leave-full-screen', () => publishFullscreen(false));
  }
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // A page from an agent must not reach the network around its policy.
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  // The only frames the workbench holds draw diagrams and agents' pages, and neither may go anywhere else.
  contents.on('will-frame-navigate', (event) => {
    if (event.isMainFrame || !Object.hasOwn(framePolicies, event.url.slice(workbenchOrigin.length)) || !event.url.startsWith(workbenchOrigin)) {
      event.preventDefault();
    }
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('render-process-gone', () => { void cancelOperations(); });
  // Closing the only window quits, so it is asked about before the window goes.
  owner.on('close', (event) => {
    if (quitting || !quitNeedsAnswer()) return;
    event.preventDefault();
    void askToQuit();
  });
  owner.on('closed', () => {
    detach();
    void projects.clearDraft();
    window = undefined;
  });
  await owner.loadURL(workbenchUrl);
}

function startupFailure(error: unknown) {
  log('Yokai could not start.');
  console.error('Yokai could not start', error);
  app.exit(1);
}

void app.whenReady().then(async () => {
  // Copies a quit or a crash left behind.
  if (!primary) return;
  // Only the one instance that runs: a second launch would remove the copy a review is reading.
  void removeLeftoverReviews().catch(() => {});
  app.dock?.setIcon(appIcon);
  const [, providers] = await Promise.all([
    storage.initialize().catch(() => {}), settings.load(), folderTrust.load(), preferences.load(),
  ]);
  applyPreferences();
  log(`Yokai ${app.getVersion()} started.`);
  const savedThreads = history.load();
  const savedProjects = await projects.list().catch(() => undefined);
  createAgents(providers);
  if (savedHistoryError) agents.setHistoryError(savedHistoryError);
  agents.restore(savedThreads, savedProjects && new Set(savedProjects.map(({ id }) => id)));
  await loadWorkbenchAssets();
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  for (const action of Object.keys(handlers) as (keyof IpcHandlers)[]) {
    ipcMain.handle(workbenchChannels[action], (event, args: unknown) => {
      const frame = event.senderFrame;
      const trusted = fromWorkbench({
        matchesWindow: window?.webContents === event.sender,
        isMainFrame: frame !== null && frame === event.sender.mainFrame,
        origin: frame?.origin,
        url: frame?.url,
      });
      if (!trusted) return { ok: false, error: { code: 'FORBIDDEN', message: 'IPC sender is not the Yokai workbench' } };
      return receive(handlers, action, args);
    });
  }
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !details.url.startsWith(workbenchOrigin + '/') });
  });
  await createWindow();
  void restoreExtensions().catch(() => log('Trusted extensions could not be loaded.'));
  watchForUpdates();
  app.on('activate', () => {
    if (!window && !quitting) void createWindow().catch(startupFailure);
  });
}).catch(startupFailure);

app.on('window-all-closed', () => app.quit());
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
app.on('before-quit', (event) => {
  if (!primary || quitting) return;
  event.preventDefault();
  if (quitNeedsAnswer()) {
    void askToQuit();
    return;
  }
  startQuitting();
  // Whatever is being asked is answered no.
  detachHost?.();
  credentialPrompts.abort();
  terminals.dispose();
  // Its agent is ended and its copy removed before the app goes, but quitting does not hang on it.
  const reviewsClosed = Promise.race([reviews.close(), new Promise((resolve) => { setTimeout(resolve, 5_000).unref(); })]);
  void Promise.allSettled([reviewsClosed, cancelOperations(true), manager.shutdown(), setup.dispose().then(() => settings.flush()), preferences.flush(), trust.flush(), credentialWrite])
    .then(() => history.flush()).finally(() => { storage.close(); app.quit(); });
});
