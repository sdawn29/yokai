import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, session, shell, utilityProcess } from 'electron';
import { nativeThread } from '../agents/native-thread';
import type { ToolRegistry } from '../agents/agent-tools';
import { lmStudio } from '../agents/lm-studio';
import { ollama } from '../agents/ollama';
import { mockAgent } from '../agents/mock-adapter';
import { AgentSessions } from '../agents/sessions';
import type { ExternalAgentFactory } from '../agents/adapter';
import { AgentHistory } from '../agents/history';
import { cursorAgent, launchCursor, listCursorModels } from '../agents/cursor-adapter';
import { previewCodex } from '../agents/codex-models';
import { codexAgent } from '../agents/codex-adapter';
import { claudeAgent, launchClaude } from '../agents/claude-adapter';
import { modelSettingsFromCatalog, readAcpModelCatalog } from '../agents/acp-models';
import { discover } from '../extension/discovery';
import { CredentialBroker } from '../extension/credential-broker';
import { macKeychain } from '../extension/keychain';
import { promptForCredential } from './credential-prompt';
import { ExtensionManager } from '../extension/manager';
import { listProjectSkills, readProjectSkill } from '../projects/project-skills';
import { readActivityFile, workspaceAncestors, workspacePath } from '../projects/activity-file';
import { listWorkspaceDirectory } from '../projects/workspace-directory';
import { readWorkspaceChanges } from '../projects/workspace-changes';
import { searchWorkspaceFiles } from '../projects/workspace-search';
import { spawn as spawnPty } from 'node-pty';
import { shellEnv, Terminals, userShell } from '../terminal/terminals';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { ProjectStore } from '../projects/project-store';
import { actionSchemas, agentProviderNames, externalAgentProvider, isExternalAgent, macWindowChrome, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentModel, AgentProvider, AgentSession, NativeAgentProvider, ExternalAgentProvider, SettingsSnapshot, SetupStepId } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { ProviderSetup } from '../setup/provider-setup';
import { WorkbenchDatabase } from '../storage/workbench-database';
import { receive } from './ipc';
import { desktopLimits, isWorkbenchDocument, settingsStorage, setupConfig, setupGuides, workbenchHost, workbenchOrigin, workbenchScheme, workbenchUrl } from '../config/constants';
import { agentChanged, fullscreenChanged, terminalOutput, workbenchChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import type { IpcHandlers } from './ipc';

const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: workbenchScheme, privileges: { standard: true, secure: true } }]);
app.setName('Yokai');
const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);
const storage = new WorkbenchDatabase(path.join(app.getPath('userData'), 'workbench'));
const projects = new ProjectStore(storage);

let window: BrowserWindow | undefined;
let quitting = false;
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
const operations = new Map<string, AbortController>();
const settings = new SettingsStore(path.join(app.getPath('userData'), ...settingsStorage.location));
const agentTools: ToolRegistry = {
  list: () => manager.snapshot().tools,
  invoke: (id, input, signal) => manager.tool(id, input, signal),
};
const localAdapters = { ollama, lmstudio: lmStudio };
function nativeProvider(provider: NativeAgentProvider, { enabled, configured, model, port }: SettingsSnapshot['local'][NativeAgentProvider]) {
  if (!enabled || !configured) return undefined;
  const adapter = localAdapters[provider](model, port);
  return {
    model: { id: model, name: model },
    create: (previousTurns: Parameters<typeof nativeThread>[2], summary: NonNullable<Parameters<typeof nativeThread>[4]>) =>
      nativeThread(adapter, agentTools, previousTurns, provider, summary),
    async generateTitle(prompt: string, signal: AbortSignal) {
      const result = await adapter.reply([{ role: 'user', text: prompt }], [], { signal, emitText: () => {} });
      return result.calls?.length ? undefined : result.text;
    },
  };
}
const externalAdapters = { cursor: cursorAgent, codex: codexAgent, claude: claudeAgent };
const activeProviders: Partial<Record<ExternalAgentProvider, {
  executable: string; controller: AbortController; factory: ExternalAgentFactory;
}>> = {};
type CatalogProvider = Actions['listAgentModels']['args']['provider'];
type ModelPreview = Actions['listAgentModels']['result'];
const catalogs = {
  codex: { models: new Map<string | undefined, ModelPreview>() },
  claude: { models: new Map<string | undefined, ModelPreview>() },
} satisfies Record<CatalogProvider, unknown>;
let cursorModels: AgentModel[] = [];
let savedHistoryError: string | undefined;
const history = new AgentHistory(storage, (message) => {
  savedHistoryError = message;
  agents?.setHistoryError(message);
});
let checkpointed: AgentSession[] | undefined;
let agents: AgentSessions;
function configureExternalProvider(provider: ExternalAgentProvider, { enabled, available, path }: SettingsSnapshot['external'][ExternalAgentProvider]) {
  const executable = enabled && available ? path : undefined;
  const previous = activeProviders[provider];
  if (previous?.executable === executable) return previous?.factory;

  previous?.controller.abort(new YokaiError('CANCELLED', `${agentProviderNames[provider]} settings changed.`));
  if (provider === 'cursor') cursorModels = [];
  else catalogs[provider].models.clear();

  if (!executable) {
    delete activeProviders[provider];
    return undefined;
  }
  const factory: ExternalAgentFactory = (workspace, roots, modelsChanged, model, purpose, settings) => Object.assign(
    externalAdapters[provider](executable, workspace, roots, modelsChanged, model, purpose ? undefined : agentTools, settings, Boolean(purpose)),
    { executable },
  );
  activeProviders[provider] = { executable, controller: new AbortController(), factory };
  return factory;
}

function requireExternalProvider(provider: ExternalAgentProvider) {
  const active = activeProviders[provider];
  if (!active) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
  return active;
}

function createAgents(config: Awaited<ReturnType<SettingsStore['load']>>) {
  return new AgentSessions(mockAgent, (snapshot) => {
    if (checkpointed !== snapshot.sessions) {
      checkpointed = snapshot.sessions;
      history.checkpoint(agents.savedSessions());
    }
    const contents = window?.webContents;
    if (contents && !contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(agentChanged, snapshot);
  }, {
    cursor: configureExternalProvider('cursor', config.external.cursor),
    claude: configureExternalProvider('claude', config.external.claude),
    codex: configureExternalProvider('codex', config.external.codex),
  }, {
    ollama: nativeProvider('ollama', config.local.ollama),
    lmstudio: nativeProvider('lmstudio', config.local.lmstudio),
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
  const catalog = provider === 'cursor' ? undefined : catalogs[provider].models.get(projectId);
  const models = provider === 'cursor' ? (cursorModels.length ? cursorModels : cachedCursorModels())
    : (catalog ?? cachedAgentCatalog(provider, projectId))?.options;
  const model = models?.find(({ id }) => id === modelId);
  if (!model) throw new YokaiError('INVALID_INPUT', `Choose a model from the current ${agentProviderNames[provider]} model list.`);
  return model;
}

function readCachedCatalog(provider: ExternalAgentProvider, projectId?: string) {
  const executable = activeProviders[provider]?.executable;
  if (!executable) return;
  try {
    return storage.readModelCatalog(provider, executable, projectId);
  } catch {
    return undefined;
  }
}

function cachedCursorModels() {
  return actionSchemas.listCursorModels.result.safeParse(readCachedCatalog('cursor')).data;
}

function cachedAgentCatalog(provider: CatalogProvider, projectId?: string) {
  // The persisted cache is scoped to the executable and project, not the signed-in account.
  if (provider === 'codex') return;
  return actionSchemas.listAgentModels.result.safeParse(readCachedCatalog(provider, projectId)).data;
}

function saveCatalog(provider: ExternalAgentProvider, executable: string, catalog: AgentModel[] | ModelPreview, projectId?: string) {
  try {
    storage.saveModelCatalog(provider, executable, catalog, projectId);
  } catch (error) {
    console.warn('Could not cache the agent model list', error);
  }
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

async function validateAgentRoots(roots: readonly string[], projectId?: string) {
  const current = projectId ? await projects.workspaces(projectId) : await Promise.all(roots.map(async (root) => {
    if (!path.isAbsolute(root)) return undefined;
    const canonical = await realpath(root).catch(() => undefined);
    return canonical && (await stat(canonical).catch(() => undefined))?.isDirectory() ? canonical : undefined;
  }));
  if (current.length !== roots.length || roots.some((root, index) => root !== current[index])) {
    throw new YokaiError('FORBIDDEN', 'The original workspace folders changed.');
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

function runExternal<T>(requestId: string, provider: ExternalAgentProvider,
  invoke: (executable: string, signal: AbortSignal) => Promise<T>) {
  return run(requestId, async (requestSignal) => {
    const { executable, controller } = requireExternalProvider(provider);
    const signal = AbortSignal.any([requestSignal, controller.signal]);
    const result = await invoke(executable, signal);
    signal.throwIfAborted();
    return result;
  });
}

async function cancelOperations(onExit = false) {
  for (const controller of operations.values()) controller.abort();
  operations.clear();
  await agents?.stopAll(onExit);
}

async function pickAgentExecutable(provider: ExternalAgentProvider) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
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
    if (choice.canceled || !choice.filePaths[0] || owner.isDestroyed() || quitting) return settings.snapshot();
    return await applyExternalSettings(provider, settings.setExecutable(provider, choice.filePaths[0]));
  } finally {
    choosingPath = false;
  }
}

function ensureSettingsWritable() {
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing.');
}

async function applyExternalSettings(provider: ExternalAgentProvider, write: Promise<SettingsSnapshot>) {
  const snapshot = await write;
  if (!quitting) agents.setExternalProvider(provider, configureExternalProvider(provider, snapshot.external[provider]));
  return snapshot;
}

const setup = new ProviderSetup({
  home: homedir(),
  env: process.env,
  executables: () => {
    const { external } = settings.snapshot();
    return { cursor: external.cursor.available, codex: external.codex.available, claude: external.claude.available };
  },
  ports: () => {
    const { local } = settings.snapshot();
    return { ollama: local.ollama.port, lmstudio: local.lmstudio.port };
  },
  onInstalled: setupInstalled,
});

/** Starts using what was just installed without a restart. */
async function setupInstalled(id: SetupStepId) {
  if (quitting) return;
  if (id === 'codexCli' || id === 'claudeAcp') {
    const provider = id === 'codexCli' ? 'codex' : 'claude';
    const { external, loadError } = settings.snapshot();
    const stale = external[provider].custom && !external[provider].available && !loadError;
    await applyExternalSettings(provider, stale ? settings.setExecutable(provider) : Promise.resolve(settings.snapshot()));
  } else if (id === 'ollamaModel') {
    const { local, loadError } = settings.snapshot();
    if (local.ollama.model || local.ollama.modelOverride || loadError) return;
    const snapshot = await settings.setLocal({ provider: 'ollama', model: setupConfig.ollamaModel });
    agents.setNativeProvider('ollama', nativeProvider('ollama', snapshot.local.ollama));
  }
}

async function installSetupStep(id: SetupStepId) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (choosingPath) throw new YokaiError('BUSY', 'Another native dialog is open.');
  choosingPath = true;
  try {
    const step = (await setup.snapshot()).steps.find((entry) => entry.id === id);
    const { external } = settings.snapshot();
    const overridden = (id === 'codexCli' && external.codex.overridden) || (id === 'claudeAcp' && external.claude.overridden);
    if (!step?.install || overridden) throw new YokaiError('FORBIDDEN', 'Yokai cannot install this step.');
    const model = id === 'ollamaModel';
    const { response } = await dialog.showMessageBox(owner, {
      type: 'question',
      title: model ? 'Download model?' : 'Install with npm?',
      message: model ? `Download ${setupConfig.ollamaModel} with Ollama?` : `Install ${step.title}?`,
      detail: `${model ? 'The download is a few gigabytes.' : 'npm downloads the package and installs it for your user account.'}\n\n${step.command ?? ''}`,
      buttons: ['Cancel', model ? 'Download' : 'Install'], defaultId: 0, cancelId: 0, noLink: true,
    });
    if (response !== 1 || owner.isDestroyed() || quitting) return await setup.snapshot();
    return await setup.install(id);
  } finally {
    choosingPath = false;
  }
}

/** Picks up tools installed from a terminal while Yokai is open. */
function refreshExternalProviders() {
  if (quitting) return;
  const { external } = settings.snapshot();
  for (const provider of externalAgentProvider.options) {
    const { enabled, available, path: executable } = external[provider];
    if ((enabled && available ? executable : undefined) === activeProviders[provider]?.executable) continue;
    agents.setExternalProvider(provider, configureExternalProvider(provider, external[provider]));
  }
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

const terminals = new Terminals({
  spawn: (file, args, options) => spawnPty(file, args, options),
  publish: (event) => {
    if (window && !window.isDestroyed() && isWorkbenchDocument(window.webContents.getURL())) window.webContents.send(terminalOutput, event);
  },
  shell: userShell(process.platform, process.env),
  env: shellEnv(process.env, process.platform),
  platform: process.platform,
});

/** The folder a thread's shell starts in, from the app's own records. */
async function terminalFolder(sessionId: string) {
  const [folder] = await withWorkspace({ kind: 'thread', sessionId }, async (roots) => roots);
  // The thread may have been deleted while its folder was read.
  agents.workspace(sessionId);
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
  if (!folder) throw new YokaiError('NOT_FOUND', 'This thread has no folder to open a terminal in.');
  if (!await stat(folder).then((entry) => entry.isDirectory(), () => false)) throw new YokaiError('NOT_FOUND', 'The thread\'s folder is no longer there.');
  return folder;
}

function withWorkspace<T>(scope: WorkspaceScope, inspect: (roots: string[]) => Promise<T>) {
  const workspace = scope.kind === 'project' ? { projectId: scope.projectId, standaloneRoot: undefined } : agents.workspace(scope.sessionId);
  return workspace.projectId
    ? projects.withSourceFolders(workspace.projectId, (folders) => inspect(folders.map(({ root }) => root)))
    : inspect(workspace.standaloneRoot ? [workspace.standaloneRoot] : []);
}

const handlers: IpcHandlers = {
  getSettings: async () => settings.snapshot(),
  pickAgentExecutable: ({ provider }) => pickAgentExecutable(provider),
  resetAgentExecutable: ({ provider }) => {
    ensureSettingsWritable();
    return applyExternalSettings(provider, settings.setExecutable(provider));
  },
  setExternalProviderEnabled: (args) => {
    ensureSettingsWritable();
    return applyExternalSettings(args.provider, settings.setExternalEnabled(args));
  },
  saveLocalProvider: async (args) => {
    ensureSettingsWritable();
    const { provider } = args;
    const snapshot = await settings.setLocal(args);
    if (!quitting) agents.setNativeProvider(provider, nativeProvider(provider, snapshot.local[provider]));
    return snapshot;
  },
  getSetup: () => {
    refreshExternalProviders();
    return setup.snapshot();
  },
  installSetupStep: ({ id }) => installSetupStep(id),
  cancelSetupInstall: () => setup.cancel(),
  copySetupCommand: async ({ id }) => {
    const command = (await setup.snapshot()).steps.find((entry) => entry.id === id)?.command;
    if (!command) throw new YokaiError('NOT_FOUND', 'This step has no command.');
    await clipboard.writeText(command);
    return null;
  },
  openSetupGuide: async ({ id }) => {
    if (!Object.hasOwn(setupGuides, id)) throw new YokaiError('NOT_FOUND', 'This step has no guide.');
    await shell.openExternal(setupGuides[id as keyof typeof setupGuides]);
    return null;
  },
  agentSnapshot: async () => agents.snapshot(),
  copyReplyCode: async ({ code }) => { await clipboard.writeText(code); return null; },
  openReplyLink: async ({ url }) => { await shell.openExternal(new URL(url).href); return null; },
  readActivityFile: (args) => run(args.requestId, async (signal) => {
    const line = agents.activityFile(args);
    return withWorkspace({ kind: 'thread', sessionId: args.sessionId }, async (roots) => {
      const file = await readActivityFile(roots, args.path, signal);
      return { ...file, line, ancestors: workspaceAncestors(roots, file.path) };
    });
  }),
  setActivityDiffContext: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.setActivityDiffContext(args);
    return null;
  },
  setActivityDiffPosition: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.setActivityDiffPosition(args);
    return null;
  },
  setActivityDisclosure: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.setActivityDisclosure(args);
    return null;
  },
  listWorkspaceDirectory: ({ scope, directory, include, requestId }) => run(requestId, (signal) =>
    withWorkspace(scope, (roots) => listWorkspaceDirectory(roots, directory, include, signal))),
  readWorkspaceFile: ({ scope, path, requestId }) => run(requestId, (signal) =>
    withWorkspace(scope, async (roots) => {
      const file = await readActivityFile(roots, path, signal);
      return { ...file, ancestors: workspaceAncestors(roots, file.path) };
    })),
  readWorkspaceChanges: ({ scope, requestId }) => run(requestId, (signal) =>
    withWorkspace(scope, (roots) => readWorkspaceChanges(roots, signal))),
  searchWorkspaceFiles: ({ scope, query, requestId }) => run(requestId, (signal) =>
    withWorkspace(scope, (roots) => searchWorkspaceFiles(roots, query, signal))),
  setWorkspaceFilesState: async ({ sessionId, expanded, file, previewScroll, ...pane }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return withWorkspace({ kind: 'thread', sessionId }, async (roots) => {
      const folders = expanded?.map((path) => workspacePath(roots, path, true).filename);
      const selection = file && { ...file, path: workspacePath(roots, file.path).filename };
      const preview = previewScroll && { ...previewScroll, path: workspacePath(roots, previewScroll.path).filename };
      agents.setWorkspaceFilesState({
        sessionId, ...pane, expanded: folders && [...new Set(folders)], file: selection, previewScroll: preview,
      });
      return null;
    });
  },
  searchConversations: async ({ query }) => {
    history.flush();
    return storage.searchConversations(query);
  },
  cachedAgentModels: async ({ projectId }) => ({
    cursor: cursorModels.length ? cursorModels : cachedCursorModels(),
    codex: catalogs.codex.models.get(projectId) ?? cachedAgentCatalog('codex', projectId),
    claude: catalogs.claude.models.get(projectId) ?? cachedAgentCatalog('claude', projectId),
  }),
  listCursorModels: ({ requestId }) => runExternal(requestId, 'cursor', async (executable, signal) => {
    const models = await listCursorModels(executable, signal);
    signal.throwIfAborted();
    cursorModels = models;
    saveCatalog('cursor', executable, models);
    return cursorModels;
  }),
  listAgentCommands: ({ requestId, provider, projectId }) => runExternal(requestId, provider, async (_executable, signal) => {
    const temporary = projectId ? undefined : await mkdtemp(path.join(tmpdir(), 'yokai-agent-commands-'));
    try {
      const roots = projectId ? await projects.workspaces(projectId) : [await realpath(temporary!)];
      signal.throwIfAborted();
      return await agents.discoverCommands(provider, roots, signal);
    } finally {
      if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => {});
    }
  }),
  listAgentModels: ({ requestId, provider, projectId }) => runExternal(requestId, provider, async (executable, signal) => {
    const { models: cachedModels } = catalogs[provider];
    const name = agentProviderNames[provider];
    const temporary = projectId ? undefined : await mkdtemp(path.join(tmpdir(), 'yokai-agent-models-'));
    try {
      const [workspace, ...additionalRoots] = projectId ? await projects.workspaces(projectId) : [await realpath(temporary!)];
      if (!workspace) throw new YokaiError('NOT_FOUND', 'This project is unavailable.');
      signal.throwIfAborted();
      const models = provider === 'codex' ? await previewCodex(executable, workspace, signal)
        : await readAcpModelCatalog(provider, () => launchClaude(executable, workspace), workspace, additionalRoots, signal);
      signal.throwIfAborted();
      if (!models) throw new YokaiError('FORBIDDEN', `This ${name} ACP version did not report a pre-session model list.`);
      const catalog = actionSchemas.listAgentModels.result.parse(models);
      cachedModels.set(projectId, catalog);
      if (provider !== 'codex') saveCatalog(provider, executable, catalog, projectId);
      return catalog;
    } finally {
      if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => {});
    }
  }),
  previewAgentModel: ({ requestId, provider, modelId, scope }) => runExternal(requestId, provider, async (executable, signal) => {
    const thread = scope?.kind === 'thread' ? agents.snapshot().sessions.find(({ id }) => id === scope.sessionId) : undefined;
    if (scope?.kind === 'thread' && !thread) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
    if (thread?.turns.at(-1)?.status === 'running') throw new YokaiError('BUSY', 'Finish or stop the current turn before choosing a model.');
    const projectId = scope?.kind === 'project' ? scope.projectId : thread?.projectId;
    if (!modelId || thread?.provider !== provider || !thread.models?.options.some(({ id }) => id === modelId)) {
      requestedModel(provider, modelId, projectId);
    }

    const standaloneRoot = thread && !projectId ? agents.workspace(thread.id).standaloneRoot : undefined;
    const temporary = projectId || standaloneRoot ? undefined : await mkdtemp(path.join(tmpdir(), 'yokai-model-settings-'));
    try {
      const roots = projectId ? await projects.workspaces(projectId) : [await realpath(standaloneRoot ?? temporary!)];
      const [workspace, ...additionalRoots] = roots;
      if (!workspace || standaloneRoot && workspace !== standaloneRoot) {
        throw new YokaiError('NOT_FOUND', 'This workspace is unavailable.');
      }
      signal.throwIfAborted();
      const threadExecutable = thread?.provider === provider ? agents.threadExecutable(thread.id) : undefined;
      const previewExecutable = threadExecutable ?? executable;
      if (provider === 'codex') {
        return modelSettingsFromCatalog(await previewCodex(previewExecutable, workspace, signal, modelId), modelId);
      }
      const launch = {
        cursor: () => launchCursor(previewExecutable, workspace, additionalRoots, modelId),
        claude: () => launchClaude(previewExecutable, workspace),
      }[provider];
      const catalog = await readAcpModelCatalog(provider, launch, workspace,
        provider === 'cursor' ? [] : additionalRoots, signal);
      signal.throwIfAborted();
      return modelSettingsFromCatalog(catalog, modelId);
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
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return projects.add(name, folderIds);
  },
  removeProject: async ({ id }) => {
    await projects.remove(id);
    for (const { models } of Object.values(catalogs)) models.delete(id);
    agents.detachProject(id);
    return null;
  },
  createAgentSession: async ({ provider, projectId, firstPrompt, attachments, modelId, modelSettings, planMode }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const external = isExternalAgent(provider) ? requireExternalProvider(provider) : undefined;
    const model = requestedModel(provider, modelId, projectId);
    const roots = await agentRoots(provider, projectId);
    if (!roots || quitting) return null;
    external?.controller.signal.throwIfAborted();
    const sessionId = agents.create(provider, roots, projectId, model, modelSettings);
    if (firstPrompt || attachments) agents.send({ sessionId, prompt: firstPrompt ?? '', scenario: 'reply', planMode, ...(attachments && { attachments }) });
    return sessionId;
  },
  forkAgentSession: ({ requestId, sessionId, turnId }) => runExternal(requestId, 'codex', (_executable, signal) =>
    agents.fork(sessionId, turnId, validateAgentRoots, signal)),
  resumeAgentSession: async ({ sessionId }) => {
    const owner = window;
    await agents.resume(sessionId, async (roots, projectId) => {
      if (quitting || !owner || window !== owner || owner.isDestroyed()) {
        throw new YokaiError('CANCELLED', 'Workbench is closing');
      }
      await validateAgentRoots(roots, projectId);
    });
    return null;
  },
  openTerminal: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return terminals.open(args, await terminalFolder(args.sessionId));
  },
  writeTerminal: async (args) => {
    terminals.write(args);
    return null;
  },
  resizeTerminal: async (args) => {
    terminals.resize(args);
    return null;
  },
  closeTerminal: async (args) => terminals.close(args),
  deleteAgentSession: async ({ sessionId }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await agents.delete(sessionId, () => history.remove(sessionId));
    terminals.closeSession(sessionId);
    return null;
  },
  sendAgentPrompt: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    if (args.fromTranscript || agents.snapshot().sessions.some(({ id, contextLimitReached }) => id === args.sessionId && contextLimitReached)) {
      const owner = window;
      await agents.continueFromTranscript(args, async (provider, projectId, standaloneRoot) => {
        if (!owner || owner.isDestroyed()) throw new YokaiError('CANCELLED', 'Workbench is closing');
        const external = requireExternalProvider(provider);
        const roots = await agentRoots(provider, projectId, standaloneRoot);
        external.controller.signal.throwIfAborted();
        if (quitting || window !== owner || owner.isDestroyed()) throw new YokaiError('CANCELLED', 'Workbench is closing');
        if (!roots) throw new YokaiError('CANCELLED', 'Workspace selection was cancelled.');
        return roots;
      }, async (roots, projectId) => {
        if (quitting || !owner || window !== owner || owner.isDestroyed()) throw new YokaiError('CANCELLED', 'Workbench is closing');
        await validateAgentRoots(roots, projectId);
      });
    } else agents.send(args);
    return null;
  },
  setAgentModel: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return agents.setModel(args);
  },
  switchAgent: async (args) => {
    const owner = window;
    if (quitting || !owner) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await agents.switchAgent(args, async (projectId, standaloneRoot) => {
      const external = isExternalAgent(args.provider) ? requireExternalProvider(args.provider) : undefined;
      const model = requestedModel(args.provider, args.modelId, projectId);
      const roots = args.provider === 'mock' ? [] : await agentRoots(args.provider, projectId, standaloneRoot);
      external?.controller.signal.throwIfAborted();
      return roots && !quitting && window === owner && !owner.isDestroyed() ? { roots, model } : undefined;
    });
    return null;
  },
  stopAgentWork: async (args) => { await agents.stopWork(args); return null; },
  steerAgentTurn: async (args) => { await agents.steer(args); return null; },
  stopAgentTurn: async (args) => { agents.stop(args); return null; },
  answerAgentApproval: async (args) => { agents.answer(args); return null; },
  answerAgentQuestion: async (args) => { agents.answerQuestion(args); return null; },
  snapshot: async () => manager.snapshot(),
  addFolder: () => addExtension(false),
  addExample: () => addExtension(true),
  setEnabled: async ({ id, enabled }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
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
    '.png': 'image/png', '.woff2': 'font/woff2',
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
    width: 1180, height: 770, minWidth: 720, minHeight: 520, backgroundColor: '#151515',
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
  terminals.dispose();
  void Promise.allSettled([cancelOperations(true), manager.shutdown(), setup.dispose().then(() => settings.flush()), credentialWrite])
    .then(() => history.flush()).finally(() => { storage.close(); app.quit(); });
});
