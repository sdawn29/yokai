import { rm } from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { macWindowChrome } from '@yokai/workbench-contract';
import type { Actions, AppUpdateActions, BrowserActions } from '@yokai/workbench-contract';
import { appUpdateChanged, appUpdateChannels, browserChannels, fullscreenChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import { isWorkbenchDocument, workbenchOrigin, workbenchUrl, setupConfig } from '../config/constants';
import { PreferencesStore } from '../config/preferences-store';
import type { DesktopState } from '../service/host';
import { createLog } from '../service/log';
import { eventChannels } from '../shared/service-messages';
import { AppUpdates } from './app-updates';
import { framePolicies, loadWorkbenchAssets } from './assets';
import { appPageUrl } from '../config/pages';
import { browserPages } from './browser';
import type { BrowserPages } from './browser';
import { confirmOver } from './confirmation-view';
import { applyDesktopState, applyTheme, currentTheme, desktopHost } from './desktop-host';
import { relay } from './ipc';
import { SavedPages } from './saved-pages';
import { startService } from './service-process';
import type { Exit, ServiceProcess } from './service-process';
import { prepareUpdate, restartIntoUpdate } from './update-installer';

// Before the lock: the profile, which the lock is for, is found by this name.
app.setName('Yokai');
const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);

const log = createLog(path.join(app.getPath('userData'), 'logs'));
const appIcon = path.join(app.getAppPath(), 'assets', 'yokai.png');

const quitQuestion = {
  title: 'Quit Yokai?', body: 'A turn is still running. Quitting stops it.', details: [], confirm: 'Quit', danger: true,
};
const restartQuestion = {
  title: 'Restart Yokai?', body: 'A turn is still running. Restarting stops it.', details: [], confirm: 'Restart', danger: true,
};
const failures = {
  locked: ['Yokai is already running', 'Quit the other copy, then open Yokai again. If Yokai runs in the background, stop it with yokai uninstall.'],
  start: ['Yokai could not start', 'Open Yokai again. If this keeps happening, check the log.'],
  crashed: ['Yokai stopped working', 'Your threads are saved. Open Yokai again to continue.'],
} as const;

let quitConfirmed = false;
let askingToQuit = false;
let quitting = false;
let stopped = false;
/** The updater closes the window and quits by itself. */
let installing = false;

let service: ServiceProcess | undefined;
let desktop: DesktopState | undefined;
let window: BrowserWindow | undefined;
let pages: BrowserPages | undefined;
let loading: Promise<void> | undefined;
/** Ends when the window or the service goes, which answers no to whatever is being asked. */
let questions = new AbortController();

const updateFolder = path.join(app.getPath('userData'), 'updates');
const updates = new AppUpdates({
  // Read at each call, so a test can replace what Electron answers.
  version: () => app.getVersion(), bundle: () => path.resolve(app.getPath('exe'), '../../..'), request: (...args) => fetch(...args),
  arch: process.arch, folder: updateFolder, prepare: prepareUpdate, restart: restartToUpdate, log,
  openPage: (url) => shell.openExternal(url),
  changed(update) {
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
    if (isWorkbenchDocument(window.webContents.getURL())) window.webContents.send(appUpdateChanged, update);
  },
});

function showState(state: DesktopState) {
  desktop = state;
  if (process.env[setupConfig.checkEnv] !== 'off') updates.automatic(state.preferences.checkAppUpdates);
  applyDesktopState(state);
}

const describe = ({ code, signal }: Exit) => signal ?? (code === null ? 'it did not run' : `exit code ${code}`);

function launchService() {
  return startService({
    profile: app.getPath('userData'), appFolder: app.getAppPath(), version: app.getVersion(),
    electron: process.versions.electron, chrome: process.versions.chrome, systemVersion: process.getSystemVersion(),
  }, {
    event(name, payload) {
      if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
      if (isWorkbenchDocument(window.webContents.getURL())) window.webContents.send(eventChannels[name], payload);
    },
    state: showState,
    restarted(exit) {
      log(`The service crashed and was started again (${describe(exit)}).`);
      questions.abort();
      // Its turns ended with it.
      if (desktop) showState({ ...desktop, running: 0, needingAnswer: 0 });
      const owner = window;
      if (!owner) return;
      attach(owner);
      // Reloading a page that is still loading would fail its load.
      void loading?.then(() => { if (!owner.isDestroyed()) owner.webContents.reload(); }, () => {});
    },
    ended() {
      questions.abort();
      quitConfirmed = true;
      app.quit();
    },
    failed(reason, exit) {
      const [title, content] = failures[reason];
      log(`The service failed: ${reason} (${describe(exit)}).`);
      quitting = true;
      questions.abort();
      // The box blocks, so an open question is taken away first.
      setImmediate(() => {
        dialog.showErrorBox(title, content);
        app.exit(1);
      });
    },
  });
}

function attach(owner: BrowserWindow) {
  questions = new AbortController();
  if (pages) service?.attach(desktopHost(owner, questions.signal, pages));
}

function quitNeedsAnswer() {
  return !quitConfirmed && Boolean(window) && desktop !== undefined && desktop.preferences.confirmQuit && desktop.running > 0;
}

async function agreedToStop(question: typeof quitQuestion) {
  const owner = window;
  if (!owner || askingToQuit) return false;
  askingToQuit = true;
  try {
    quitConfirmed = await confirmOver(owner, question, currentTheme(), questions.signal);
    return quitConfirmed;
  } finally {
    askingToQuit = false;
  }
}

async function askToQuit() {
  if (await agreedToStop(quitQuestion)) app.quit();
}

/** Saves and ends everything. What is quitting must not be asked about again. */
async function shutDown() {
  quitting = true;
  // Told first, so that the service does not take an unanswered question for a no.
  const saved = service?.stop();
  questions.abort();
  await Promise.allSettled([saved, updates.dispose()]);
  stopped = true;
}

async function restartToUpdate() {
  if (quitting || (quitNeedsAnswer() && !await agreedToStop(restartQuestion))) return;
  await shutDown();
  installing = true;
  // The update is installed on quitting too, only without opening Yokai again.
  restartIntoUpdate(() => { installing = false; app.quit(); });
}

async function createWindow() {
  if (quitting) return;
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
  pages = browserPages(owner, new SavedPages(path.join(app.getPath('userData'), 'workbench', 'browser-pages.json')));
  // Before it loads: the page may ask for something that needs the host while it does.
  attach(owner);
  const contents = owner.webContents;
  if (process.platform === 'darwin') {
    const publishFullscreen = (fullscreen: boolean) => {
      if (!contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(fullscreenChanged, fullscreen);
    };
    contents.on('did-finish-load', () => publishFullscreen(owner.isFullScreen()));
    // Pastes as plain text, as in a browser. Electron's own menu has it only with Option too.
    contents.on('before-input-event', (_event, input) => {
      if (input.type !== 'keyDown' || input.key.toLowerCase() !== 'v' || !input.meta || !input.shift || input.alt || input.control) return;
      // After the page has seen the key, by which the message box knows not to make an attachment of it.
      setImmediate(() => { if (!contents.isDestroyed()) contents.pasteAndMatchStyle(); });
    });
    owner.on('enter-full-screen', () => publishFullscreen(true));
    owner.on('leave-full-screen', () => publishFullscreen(false));
  }
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // A page from an agent must not reach the network around its policy.
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  // The only frames the workbench holds draw diagrams and agents' pages, and neither may go anywhere else.
  contents.on('will-frame-navigate', (event) => {
    const own = event.url.startsWith(workbenchOrigin) && Object.hasOwn(framePolicies, event.url.slice(workbenchOrigin.length));
    // An app stays where it was put: another server's origin would hand it that server's storage.
    const moved = appPageUrl.test(event.frame?.url ?? '') && event.url !== event.frame?.url;
    if (event.isMainFrame || moved || !(own || appPageUrl.test(event.url))) {
      event.preventDefault();
    }
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('render-process-gone', () => { service?.cancelAll(); });
  // Closing the only window quits, unless devices connect to this Mac, so quitting is asked about before the window goes.
  let closing = false;
  owner.on('close', (event) => {
    closing = quitting || Boolean(desktop?.remoteAccess) || !quitNeedsAnswer();
    if (closing) return;
    event.preventDefault();
    void askToQuit();
  });
  owner.on('closed', () => {
    // Told first, so that the service does not take an unanswered question for a no.
    service?.detach();
    questions.abort();
    window = pages = undefined;
  });
  loading = owner.loadURL(workbenchUrl);
  // Closing the window ends its load, which is no failure.
  await loading.catch((error: unknown) => { if (!closing) throw error; });
}

function startupFailure(error: unknown) {
  log('Yokai could not start.');
  console.error('Yokai could not start', error);
  app.exit(1);
}

void app.whenReady().then(async () => {
  if (!primary || quitting) return;
  app.dock?.setIcon(appIcon);
  // Left by a download that Yokai did not live to finish.
  void rm(updateFolder, { recursive: true, force: true }).catch(() => {});
  service = launchService();
  // The window does not wait for the service, which holds what the page asks until it is ready. Only the service writes this file.
  const saved = new PreferencesStore(path.join(app.getPath('userData'), 'workbench', 'preferences.json')).load();
  const [preferences] = await Promise.all([saved, loadWorkbenchAssets()]);
  // The service may have been quicker, and then it knows better.
  if (!desktop) applyTheme(preferences);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  // The names of the installed fonts, for Yokai's own page to offer in Settings. Nothing else is allowed, and web pages have a session of their own.
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin) =>
    permission === 'local-fonts' && contents === window?.webContents && origin.replace(/\/$/, '') === workbenchOrigin);
  const senderOf = ({ senderFrame: frame, sender }: IpcMainInvokeEvent) => ({
    matchesWindow: window?.webContents === sender,
    isMainFrame: frame !== null && frame === sender.mainFrame,
    origin: frame?.origin,
    url: frame?.url,
  });
  for (const action of Object.keys(workbenchChannels) as (keyof Actions)[]) {
    ipcMain.handle(workbenchChannels[action], (event, args: unknown) => relay(senderOf(event), () => service!.call(action, args)));
  }
  for (const action of Object.keys(browserChannels) as (keyof BrowserActions)[]) {
    ipcMain.handle(browserChannels[action], (event, args: unknown) => relay(senderOf(event), () => pages!.call(action, args)));
  }
  for (const action of Object.keys(appUpdateChannels) as (keyof AppUpdateActions)[]) {
    ipcMain.handle(appUpdateChannels[action], (event, args: unknown) => relay(senderOf(event), () => updates.call(action, args)));
  }
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    // An MCP server's app loads what its own policy allows: its maps, scripts and pictures. Nothing else leaves.
    const fromApp = appPageUrl.test(details.frame?.url ?? '') && /^(https|wss):/.test(details.url);
    callback({ cancel: !fromApp && !appPageUrl.test(details.url) && !details.url.startsWith(workbenchOrigin + '/') });
  });
  // What an app loads says who is asking, as OpenStreetMap and others require of a program that is not a browser.
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const requestHeaders = appPageUrl.test(details.frame?.url ?? '')
      ? { ...details.requestHeaders, 'User-Agent': `Yokai/${app.getVersion()}` } : details.requestHeaders;
    callback({ requestHeaders });
  });
  await createWindow();
  app.on('activate', () => {
    if (!window && !quitting) void createWindow().catch(startupFailure);
  });
}).catch(startupFailure);

// With remote access on, Yokai stays in the Dock for the paired devices; Quit stops it.
app.on('window-all-closed', () => { if (!desktop?.remoteAccess && !installing) app.quit(); });
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
app.on('before-quit', (event) => {
  if (!primary || stopped) return;
  event.preventDefault();
  if (quitting) return;
  if (quitNeedsAnswer()) {
    void askToQuit();
    return;
  }
  void shutDown().then(() => app.quit());
});
