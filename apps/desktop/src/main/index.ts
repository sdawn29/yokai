import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { app, BrowserWindow, dialog, ipcMain, protocol, session, utilityProcess } from 'electron';
import { nativeThread } from '../agents/native-thread';
import type { ToolRegistry } from '../agents/agent-tools';
import { lmStudio } from '../agents/lm-studio';
import type { NativeModel } from '../agents/native-thread';
import { ollama } from '../agents/ollama';
import { mockAgent } from '../agents/mock-adapter';
import { AgentSessions } from '../agents/sessions';
import { AgentHistory } from '../agents/history';
import { cursorAgent, listCursorModels } from '../agents/cursor-adapter';
import { codexAgent, launchCodex } from '../agents/codex-adapter';
import { claudeAgent, launchClaude } from '../agents/claude-adapter';
import { listAcpModels } from '../agents/acp-models';
import { discover } from '../extension/discovery';
import { CredentialBroker } from '../extension/credential-broker';
import { macKeychain } from '../extension/keychain';
import { promptForCredential } from './credential-prompt';
import { ExtensionManager } from '../extension/manager';
import { listProjectSkills, readProjectSkill } from '../projects/project-skills';
import { ProjectStore } from '../projects/project-store';
import { agentProviderNames, isExternalAgent, macWindowChrome, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentModel, AgentProvider, AgentSession, NativeAgentProvider, ExternalAgentProvider } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { WorkbenchDatabase } from '../storage/workbench-database';
import { receive } from './ipc';
import { desktopLimits, isWorkbenchDocument, settingsStorage, workbenchHost, workbenchOrigin, workbenchScheme, workbenchUrl } from '../config/constants';
import { agentChanged, fullscreenChanged, workbenchChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import type { IpcHandlers } from './ipc';

const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: workbenchScheme, privileges: { standard: true, secure: true } }]);
app.setName('Yokai');
const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);
const storage = new WorkbenchDatabase(path.join(app.getPath('userData'), 'workbench'));
const projects = new ProjectStore(storage);

let window: BrowserWindow | undefined;
let quitting = false;
let restarting = false;
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
const operations = new Map<string, AbortController>();
const settings = new SettingsStore(path.join(app.getPath('userData'), ...settingsStorage.location));
const agentTools: ToolRegistry = {
  list: () => manager.snapshot().tools,
  invoke: (id, input, signal) => manager.tool(id, input, signal),
};
function nativeProvider(provider: NativeAgentProvider, configured?: { model: AgentModel; adapter: NativeModel }) {
  if (!configured) return undefined;
  return {
    model: configured.model,
    create: (previousTurns: Parameters<typeof nativeThread>[2]) => nativeThread(configured.adapter, agentTools, previousTurns, provider),
    async generateTitle(prompt: string, signal: AbortSignal) {
      const result = await configured.adapter.reply([{ role: 'user', text: prompt }], [], { signal, emitText: () => {} });
      return result.calls?.length ? undefined : result.text;
    },
  };
}
let cursor: string | undefined;
type CatalogProvider = Actions['listAcpModels']['args']['provider'];
const catalogs = {
  codex: { executable: undefined as string | undefined, launch: launchCodex, models: new Map<string | undefined, AgentModel[]>() },
  claude: { executable: undefined as string | undefined, launch: launchClaude, models: new Map<string | undefined, AgentModel[]>() },
} satisfies Record<CatalogProvider, unknown>;
let cursorModels: AgentModel[] = [];
let savedHistoryError: string | undefined;
const history = new AgentHistory(storage, (message) => {
  savedHistoryError = message;
  agents?.setHistoryError(message);
});
let checkpointed: AgentSession[] | undefined;
let agents: AgentSessions;
function createAgents(config: Awaited<ReturnType<SettingsStore['load']>>) {
  const codex = config.external.codex.available ? config.external.codex.path : undefined;
  const claude = config.external.claude.available ? config.external.claude.path : undefined;
  const { ollama: ollamaSettings, lmstudio: lmStudioSettings } = config.local;
  cursor = config.external.cursor.available ? config.external.cursor.path : undefined;
  const cursorExecutable = cursor;
  catalogs.codex.executable = codex;
  catalogs.claude.executable = claude;
  return new AgentSessions(mockAgent, (snapshot) => {
    if (checkpointed !== snapshot.sessions) {
      checkpointed = snapshot.sessions;
      history.checkpoint(agents.savedSessions());
    }
    const contents = window?.webContents;
    if (contents && !contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(agentChanged, snapshot);
  }, {
    cursor: cursorExecutable ? (workspace, roots, modelsChanged, model, purpose) =>
      cursorAgent(cursorExecutable, workspace, roots, modelsChanged, model, purpose === 'title' ? undefined : agentTools) : undefined,
    claude: claude ? (workspace, roots, modelsChanged, model, purpose) =>
      claudeAgent(claude, workspace, roots, modelsChanged, model, purpose === 'title' ? undefined : agentTools) : undefined,
    codex: codex ? (workspace, roots, modelsChanged, model, purpose) =>
      codexAgent(codex, workspace, roots, modelsChanged, model, purpose === 'title' ? undefined : agentTools) : undefined,
  }, {
    ollama: nativeProvider('ollama', ollamaSettings.configured ? {
      model: { id: ollamaSettings.model, name: ollamaSettings.model }, adapter: ollama(ollamaSettings.model, ollamaSettings.port),
    } : undefined),
    lmstudio: nativeProvider('lmstudio', lmStudioSettings.configured ? {
      model: { id: lmStudioSettings.model, name: lmStudioSettings.model }, adapter: lmStudio(lmStudioSettings.model, lmStudioSettings.port),
    } : undefined),
  });
}
const profileKey = createHash('sha256').update(app.getPath('userData')).digest('hex');
const credentials = new CredentialBroker(macKeychain(profileKey));
const credentialPrompts = new AbortController();
let credentialWrite: Promise<void> | undefined;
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
  credentials,
);

let choosingPath = false;
async function addExtension(useExample: boolean) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable');
  if (choosingPath) throw new YokaiError('BUSY', 'An extension dialog is already open');
  choosingPath = true;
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
    choosingPath = false;
  }
}

async function selectFolders(title: string, buttonLabel: string, multiple = false) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (choosingPath) throw new YokaiError('BUSY', 'A folder dialog is already open.');
  choosingPath = true;
  try {
    const choice = await dialog.showOpenDialog(owner, {
      title, buttonLabel, properties: multiple ? ['openDirectory', 'multiSelections'] : ['openDirectory'],
    });
    if (choice.canceled || owner.isDestroyed() || quitting || !choice.filePaths.length) return;
    return choice.filePaths;
  } finally {
    choosingPath = false;
  }
}

function requestedModel(provider: AgentProvider, modelId?: string, projectId?: string) {
  if (!modelId || !isExternalAgent(provider)) return;
  const models = provider === 'cursor' ? cursorModels : catalogs[provider].models.get(projectId);
  const model = models?.find(({ id }) => id === modelId);
  if (!model) throw new YokaiError('INVALID_INPUT', `Choose a model from the current ${agentProviderNames[provider]} model list.`);
  return model;
}

async function agentRoots(provider: AgentProvider, projectId?: string, standaloneRoot?: string) {
  if (projectId) return projects.workspaces(projectId);
  if (!isExternalAgent(provider)) return [];
  if (standaloneRoot) {
    const current = await realpath(standaloneRoot).catch(() => undefined);
    if (current === standaloneRoot && (await stat(current).catch(() => undefined))?.isDirectory()) return [current];
  }
  const name = agentProviderNames[provider];
  const [folder] = (await selectFolders(`Choose a workspace for ${name}`, `Open ${name} session`)) ?? [];
  if (!folder) return;
  const root = await realpath(folder).catch(() => undefined);
  if (!root || !(await stat(root).catch(() => undefined))?.isDirectory()) throw new YokaiError('NOT_FOUND', 'The selected workspace is unavailable.');
  return [root];
}

async function run<T>(requestId: string, invoke: (signal: AbortSignal) => Promise<T>) {
  if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing');
  if (operations.has(requestId) || operations.size >= desktopLimits.rendererOperations) throw new YokaiError('BUSY', 'Operation limit reached');
  const controller = new AbortController();
  operations.set(requestId, controller);
  try {
    return await invoke(controller.signal);
  } finally {
    if (operations.get(requestId) === controller) operations.delete(requestId);
  }
}

async function cancelOperations(onExit = false) {
  for (const controller of operations.values()) controller.abort();
  operations.clear();
  await agents?.stopAll(onExit);
}

async function pickAgentExecutable(provider: ExternalAgentProvider) {
  const owner = window;
  if (!owner || quitting || restarting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  const current = settings.snapshot();
  if (current.loadError || current.external[provider].overridden) throw new YokaiError('FORBIDDEN', 'This executable cannot be changed here.');
  if (choosingPath) throw new YokaiError('BUSY', 'A file dialog is already open.');
  choosingPath = true;
  try {
    const choice = await dialog.showOpenDialog(owner, {
      title: `Choose the ${agentProviderNames[provider]} executable`,
      buttonLabel: 'Use executable',
      defaultPath: current.external[provider].path,
      properties: ['openFile'],
    });
    if (choice.canceled || !choice.filePaths[0] || owner.isDestroyed() || quitting || restarting) return settings.snapshot();
    return await settings.setExecutable(provider, choice.filePaths[0]);
  } finally {
    choosingPath = false;
  }
}

function ensureSettingsWritable() {
  if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing.');
}

async function updateExtensionCredential({ id, action }: Actions['updateExtensionCredential']['args']) {
  ensureSettingsWritable();
  const owner = window;
  if (!owner || owner.isDestroyed()) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (process.platform !== 'darwin') throw new YokaiError('FORBIDDEN', 'Extension credentials are available on macOS.');
  if (choosingPath) throw new YokaiError('BUSY', 'Another native dialog is open.');
  const scope = manager.credentialScope(id);
  choosingPath = true;
  try {
    let token: string | null = null;
    if (action === 'set') {
      token = await promptForCredential(scope, credentialPrompts.signal);
      if (token === null) return null;
    } else {
      const { response } = await dialog.showMessageBox(owner, {
        type: 'warning', title: 'Remove extension token?',
        message: `Remove the saved token for ${id}?`, detail: scope.endpoint,
        buttons: ['Cancel', 'Remove Token'], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (response !== 1) return null;
    }
    ensureSettingsWritable();
    if (owner.isDestroyed()) throw new YokaiError('CANCELLED', 'Workbench closed.');
    credentialWrite = credentials.update(scope, token);
    await credentialWrite;
    return action === 'set' ? 'saved' : 'removed';
  } finally {
    credentialWrite = undefined;
    choosingPath = false;
  }
}

const handlers: IpcHandlers = {
  getSettings: async () => settings.snapshot(),
  pickAgentExecutable: ({ provider }) => pickAgentExecutable(provider),
  resetAgentExecutable: ({ provider }) => {
    ensureSettingsWritable();
    return settings.setExecutable(provider);
  },
  saveLocalProvider: (args) => {
    ensureSettingsWritable();
    return settings.setLocal(args);
  },
  restartToApplySettings: async () => {
    ensureSettingsWritable();
    if (!settings.snapshot().restartRequired) return null;
    if (choosingPath || agents.snapshot().sessions.some(({ turns }) => turns.at(-1)?.status === 'running')) {
      throw new YokaiError('BUSY', 'Finish the current response or close the file dialog before restarting.');
    }
    restarting = true;
    setImmediate(() => {
      app.relaunch();
      app.quit();
    });
    return null;
  },
  agentSnapshot: async () => agents.snapshot(),
  searchConversations: async ({ query }) => {
    history.flush();
    return storage.searchConversations(query);
  },
  listCursorModels: ({ requestId }) => run(requestId, async (signal) => {
    if (!cursor) throw new YokaiError('NOT_FOUND', 'Cursor CLI is unavailable.');
    cursorModels = await listCursorModels(cursor, signal);
    return cursorModels;
  }),
  listAcpModels: ({ requestId, provider, projectId }) => run(requestId, async (signal) => {
    const { executable, launch, models: cachedModels } = catalogs[provider];
    const name = agentProviderNames[provider];
    if (!executable) throw new YokaiError('NOT_FOUND', `${name} ACP is unavailable.`);
    const temporary = projectId ? undefined : await mkdtemp(path.join(tmpdir(), 'yokai-acp-models-'));
    try {
      const [workspace, ...additionalRoots] = projectId ? await projects.workspaces(projectId) : [await realpath(temporary!)];
      if (!workspace) throw new YokaiError('NOT_FOUND', 'This project is unavailable.');
      const models = await listAcpModels(name, () => launch(executable, workspace), workspace, additionalRoots, signal);
      cachedModels.set(projectId, models);
      return models;
    } finally {
      if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => {});
    }
  }),
  listProjects: () => projects.list(),
  listProjectSkills: ({ projectId, requestId }) => run(requestId, (signal) =>
    projects.withSourceFolders(projectId, (folders) => listProjectSkills(folders, signal))),
  readProjectSkill: ({ projectId, folderId, name, requestId }) => run(requestId, (signal) =>
    projects.withSourceFolders(projectId, (folders) => readProjectSkill(folders, folderId, name, signal))),
  pickProjectFolders: async ({ retainedIds }) => {
    const folders = await selectFolders('Select source folders', 'Add folders', true);
    return folders ? projects.stage(folders, retainedIds) : null;
  },
  addProject: ({ name, folderIds }) => {
    if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return projects.add(name, folderIds);
  },
  removeProject: async ({ id }) => {
    await projects.remove(id);
    for (const { models } of Object.values(catalogs)) models.delete(id);
    agents.detachProject(id);
    return null;
  },
  createAgentSession: async ({ provider, projectId, firstPrompt, modelId }) => {
    if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    if (provider === 'cursor' && !cursor) throw new YokaiError('NOT_FOUND', 'Cursor CLI is unavailable.');
    if (isExternalAgent(provider) && provider !== 'cursor' && !catalogs[provider].executable) {
      throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} ACP is unavailable.`);
    }
    const model = requestedModel(provider, modelId, projectId);
    const roots = await agentRoots(provider, projectId);
    if (!roots || quitting) return null;
    const sessionId = agents.create(provider, roots, projectId, model);
    if (firstPrompt) agents.send({ sessionId, prompt: firstPrompt, scenario: 'reply' });
    return sessionId;
  },
  resumeAgentSession: async ({ sessionId }) => {
    const owner = window;
    await agents.resume(sessionId, async (roots, projectId) => {
      if (quitting || !owner || window !== owner || owner.isDestroyed()) {
        throw new YokaiError('CANCELLED', 'Workbench is closing');
      }
      const current = projectId ? await projects.workspaces(projectId) : await Promise.all(roots.map(async (root) => {
        if (!path.isAbsolute(root)) return undefined;
        const canonical = await realpath(root).catch(() => undefined);
        return canonical && (await stat(canonical).catch(() => undefined))?.isDirectory() ? canonical : undefined;
      }));
      if (current.length !== roots.length || roots.some((root, index) => root !== current[index])) {
        throw new YokaiError('FORBIDDEN', 'The original workspace folders changed. Start a new thread.');
      }
    });
    return null;
  },
  sendAgentPrompt: async (args) => {
    if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.send(args);
    return null;
  },
  setAgentModel: async (args) => {
    if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await agents.setModel(args);
    return null;
  },
  switchAgent: async (args) => {
    const owner = window;
    if (quitting || !owner) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await agents.switchAgent(args, async (projectId, standaloneRoot) => {
      const model = requestedModel(args.provider, args.modelId, projectId);
      const roots = args.provider === 'mock' ? [] : await agentRoots(args.provider, projectId, standaloneRoot);
      return roots && !quitting && window === owner && !owner.isDestroyed() ? { roots, model } : undefined;
    });
    return null;
  },
  stopAgentTurn: async (args) => { agents.stop(args); return null; },
  answerAgentApproval: async (args) => { agents.answer(args); return null; },
  snapshot: async () => manager.snapshot(),
  addFolder: () => addExtension(false),
  addExample: () => addExtension(true),
  setEnabled: async ({ id, enabled }) => {
    if (quitting || restarting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await manager.setEnabled(id, enabled);
    return null;
  },
  updateExtensionCredential,
  command: ({ id, requestId }) => run(requestId, (signal) => manager.command(id, signal)),
  view: ({ id, requestId }) => run(requestId, (signal) => manager.view(id, signal)),
  tool: ({ id, requestId, input }) => run(requestId, (signal) => manager.tool(id, input, signal, 'workbench')),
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
  const mime: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  };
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
  if (!primary) return;
  const [, providers] = await Promise.all([
    storage.initialize().catch(() => {}), settings.load(),
  ]);
  const savedThreads = history.load();
  const savedProjects = await projects.list().catch(() => undefined);
  agents = createAgents(providers);
  if (savedHistoryError) agents.setHistoryError(savedHistoryError);
  agents.restore(savedThreads, savedProjects && new Set(savedProjects.map(({ id }) => id)));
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
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
app.on('before-quit', (event) => {
  if (!primary || quitting) return;
  event.preventDefault();
  quitting = true;
  credentialPrompts.abort();
  void Promise.allSettled([cancelOperations(true), manager.shutdown(), settings.flush(), credentialWrite])
    .then(() => history.flush()).finally(() => { storage.close(); app.quit(); });
});
