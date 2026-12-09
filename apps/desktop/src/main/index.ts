import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { app, BrowserWindow, dialog, ipcMain, protocol, session, utilityProcess } from 'electron';
import { mockAgent } from '../agents/mock-adapter';
import { AgentSessions } from '../agents/sessions';
import { cursorAgent, findCursorAgent } from '../agents/cursor-adapter';
import { discover } from '../extension/discovery';
import { ExtensionManager } from '../extension/manager';
import { ProjectStore } from '../projects/project-store';
import { macWindowChrome, YokaiError } from '@yokai/workbench-contract';
import { receive } from './ipc';
import { desktopLimits, isWorkbenchDocument, projectStorage, workbenchHost, workbenchOrigin, workbenchScheme, workbenchUrl } from '../config/constants';
import { agentChanged, fullscreenChanged, workbenchChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import type { IpcHandlers } from './ipc';

const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: workbenchScheme, privileges: { standard: true, secure: true } }]);
app.setName('Yokai');
const projects = new ProjectStore(path.join(app.getPath('userData'), ...projectStorage.location));

let window: BrowserWindow | undefined;
let quitting = false;
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
const operations = new Map<string, AbortController>();
const cursor = findCursorAgent();
const agents = new AgentSessions(mockAgent, (snapshot) => {
  const contents = window?.webContents;
  if (contents && !contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(agentChanged, snapshot);
}, cursor ? (workspace) => cursorAgent(cursor, workspace) : undefined);
const manager = new ExtensionManager(
  ({ root, manifest }) => {
    const child = utilityProcess.fork(path.join(__dirname, '../extension/entry.js'), [], {
      cwd: root, env: {}, stdio: 'ignore', serviceName: `Yokai Extension ${manifest.id}`,
    });
    return {
      send: (message) => child.postMessage(message),
      kill: () => { child.kill(); },
      onMessage: (callback) => { child.on('message', callback); },
      onExit: (callback) => { child.once('exit', callback); },
    };
  },
  () => {
    snapshotTimer ??= setTimeout(() => {
      snapshotTimer = undefined;
      if (window && !window.isDestroyed() && isWorkbenchDocument(window.webContents.getURL())) {
        window.webContents.send(workbenchChanged, manager.snapshot());
      }
    }, desktopLimits.snapshotDelayMs);
  },
);

let choosingFolder = false;
async function addExtension(useExample: boolean) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable');
  if (choosingFolder) throw new YokaiError('BUSY', 'An extension dialog is already open');
  choosingFolder = true;
  try {
    const root = useExample
      ? path.resolve(app.getAppPath(), '../../extensions/example')
      : (await dialog.showOpenDialog(owner, { title: 'Select an extension folder', properties: ['openDirectory'] })).filePaths[0];
    if (!root || owner.isDestroyed() || quitting) return null;
    const candidate = await discover(root);
    if (owner.isDestroyed() || quitting) return null;
    const { response } = await dialog.showMessageBox(owner, {
      type: 'warning',
      title: 'Trust local extension?',
      message: `Trust ${candidate.manifest.name}?`,
      detail: `${candidate.manifest.id}  •  ${candidate.manifest.version}\n${candidate.root}\n\nAllow this folder to run code with your user account until Yokai exits. Only continue if you trust its contents.`,
      buttons: ['Cancel', 'Trust for This Session'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response === 1 && !owner.isDestroyed() && !quitting) manager.installTrusted(candidate);
    return null;
  } finally {
    choosingFolder = false;
  }
}

async function selectFolders(title: string, buttonLabel: string, multiple = false) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (choosingFolder) throw new YokaiError('BUSY', 'A folder dialog is already open.');
  choosingFolder = true;
  try {
    const choice = await dialog.showOpenDialog(owner, {
      title, buttonLabel, properties: multiple ? ['openDirectory', 'multiSelections'] : ['openDirectory'],
    });
    if (choice.canceled || owner.isDestroyed() || quitting || !choice.filePaths.length) return;
    return choice.filePaths;
  } finally {
    choosingFolder = false;
  }
}

async function run<T>(requestId: string, invoke: (signal: AbortSignal) => Promise<T>) {
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
  if (operations.has(requestId) || operations.size >= desktopLimits.rendererOperations) throw new YokaiError('BUSY', 'Operation limit reached');
  const controller = new AbortController();
  operations.set(requestId, controller);
  try {
    return await invoke(controller.signal);
  } finally {
    if (operations.get(requestId) === controller) operations.delete(requestId);
  }
}

async function cancelOperations() {
  for (const controller of operations.values()) controller.abort();
  operations.clear();
  await agents.stopAll();
}

const handlers: IpcHandlers = {
  agentSnapshot: async () => agents.snapshot(),
  listProjects: () => projects.list(),
  pickProjectFolders: async ({ retainedIds }) => {
    const folders = await selectFolders('Select source folders', 'Add folders', true);
    return folders ? projects.stage(folders, retainedIds) : null;
  },
  addProject: ({ name, folderIds }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return projects.add(name, folderIds);
  },
  removeProject: async ({ id }) => {
    await projects.remove(id);
    return null;
  },
  createAgentSession: async ({ provider, projectId, folderId }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    if (provider === 'cursor' && !cursor) throw new YokaiError('NOT_FOUND', 'Cursor CLI is unavailable.');
    if (projectId) {
      const workspace = await projects.workspace(projectId, folderId);
      if (quitting) return null;
      return agents.create(provider, workspace, projectId);
    }
    if (provider === 'mock') return agents.create();
    const [workspace] = await selectFolders('Choose a workspace for Cursor', 'Open Cursor session') ?? [];
    return workspace ? agents.create('cursor', workspace) : null;
  },
  sendAgentPrompt: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.send(args);
    return null;
  },
  stopAgentTurn: async (args) => { agents.stop(args); return null; },
  answerAgentApproval: async (args) => { agents.answer(args); return null; },
  snapshot: async () => manager.snapshot(),
  addFolder: () => addExtension(false),
  addExample: () => addExtension(true),
  setEnabled: async ({ id, enabled }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await manager.setEnabled(id, enabled);
    return null;
  },
  command: ({ id, requestId }) => run(requestId, (signal) => manager.command(id, signal)),
  view: ({ id, requestId }) => run(requestId, (signal) => manager.view(id, signal)),
  tool: ({ id, requestId, input }) => run(requestId, (signal) => manager.tool(id, input, signal)),
  cancel: async ({ requestId }) => {
    operations.get(requestId)?.abort();
    return null;
  },
};

async function loadWorkbenchAssets() {
  const directory = path.resolve(app.getAppPath(), '../web/dist');
  const assets = await readdir(path.join(directory, 'assets'), { withFileTypes: true });
  const files = ['index.html', ...assets.filter((file) => file.isFile()).map((file) => `assets/${file.name}`)];
  const allowed = new Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>();
  const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  await Promise.all(files.map(async (file) => {
    const type = mime[path.extname(file)];
    if (type) allowed.set('/' + file, { body: Uint8Array.from(await readFile(path.join(directory, file))), type });
  }));
  protocol.handle(workbenchScheme, (request) => {
    const url = new URL(request.url);
    const asset = request.method === 'GET' && url.host === workbenchHost && !url.search && allowed.get(url.pathname);
    if (!asset) return new Response(null, { status: 404 });
    return new Response(asset.body, {
      headers: { 'Content-Type': asset.type, 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff' },
    });
  });
}

async function createWindow() {
  const owner = new BrowserWindow({
    width: 1180, height: 770, minWidth: 720, minHeight: 520, backgroundColor: '#101010',
    title: 'Yokai',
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
  contents.on('will-frame-navigate', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('render-process-gone', () => { void cancelOperations(); });
  owner.on('closed', () => {
    void cancelOperations();
    void projects.clearDraft();
    window = undefined;
  });
  await owner.loadURL(workbenchUrl);
}

function startupFailure(error: unknown) {
  console.error('Yokai could not start', error);
  app.exit(1);
}

void app.whenReady().then(async () => {
  await loadWorkbenchAssets();
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  for (const action of Object.keys(handlers) as (keyof IpcHandlers)[]) {
    ipcMain.handle(workbenchChannels[action], (event, args: unknown) => {
      const frame = event.senderFrame;
      return receive(handlers, action, {
        matchesWindow: window?.webContents === event.sender,
        isMainFrame: frame !== null && frame === event.sender.mainFrame,
        origin: frame?.origin,
        url: frame?.url,
      }, args);
    });
  }
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !details.url.startsWith(workbenchOrigin + '/') });
  });
  await createWindow();
  app.on('activate', () => {
    if (!window && !quitting) void createWindow().catch(startupFailure);
  });
}).catch(startupFailure);

app.on('window-all-closed', () => app.quit());
app.on('before-quit', (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  void Promise.allSettled([cancelOperations(), manager.shutdown()]).then(() => app.quit());
});
