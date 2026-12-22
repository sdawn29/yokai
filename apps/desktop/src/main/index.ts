import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, nativeTheme, Notification, powerSaveBlocker, protocol, session, shell,
  utilityProcess } from 'electron';
import { nativeThread } from '../agents/native-thread';
import type { ToolRegistry } from '../agents/agent-tools';
import { lmStudio } from '../agents/lm-studio';
import { ollama } from '../agents/ollama';
import { mockAgent } from '../agents/mock-adapter';
import { createAgentFeed } from '../agents/agent-feed';
import { agentView } from '../agents/agent-view';
import { AgentSessions } from '../agents/sessions';
import type { ExternalAgentFactory } from '../agents/adapter';
import { AgentHistory } from '../agents/history';
import { grokAgent, previewGrok } from '../agents/grok-adapter';
import { cursorAgent, previewCursor } from '../agents/cursor-adapter';
import { previewCodex } from '../agents/codex-models';
import { codexAgent } from '../agents/codex-adapter';
import { claudeAgent } from '../agents/claude-adapter';
import { claudeCatalog } from '../agents/claude-models';
import { loadClaudeSdk } from '../agents/claude-sdk';
import { discover } from '../extension/discovery';
import { CredentialBroker } from '../extension/credential-broker';
import { macKeychain } from '../extension/keychain';
import { promptForCredential } from './credential-prompt';
import { ExtensionManager } from '../extension/manager';
import { listProjectSkills, readProjectSkill } from '../projects/project-skills';
import { readActivityFile, readImageFile, workspaceAncestors, workspacePath } from '../projects/activity-file';
import { fetchWebImage } from '../projects/web-image';
import { listWorkspaceDirectory } from '../projects/workspace-directory';
import { readWorkspaceChanges } from '../projects/workspace-changes';
import { blockedWhileRunning, commitDiff, findRepository, pullRequestUrl, readBranches, readHistory, readRepositories, runGitAction } from '../projects/workspace-git';
import { searchWorkspaceFiles } from '../projects/workspace-search';
import { spawn as spawnPty } from 'node-pty';
import { shellEnv, Terminals, userShell } from '../terminal/terminals';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { ProjectStore } from '../projects/project-store';
import { actionSchemas, agentProviderNames, externalAgentProvider, isExternalAgent, macWindowChrome, modelSettingsFromCatalog, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentModel, AgentProvider, AgentSession, NativeAgentProvider, ExternalAgentProvider, ProviderId, SettingsSnapshot, SetupJobKind } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { PreferencesStore } from '../config/preferences-store';
import { needingAnswer, notices, running } from '../agents/attention';
import type { Notice } from '../agents/attention';
import { exportThreads } from '../storage/thread-export';
import { createLog } from './log';
import { installedEditors, openInEditor } from './editor';
import { ProviderSetup } from '../setup/provider-setup';
import { WorkbenchDatabase } from '../storage/workbench-database';
import { FolderTrust } from '../projects/folder-trust';
import { confirmOver } from './confirmation-view';
import { receive } from './ipc';
import { cursorAcp, desktopLimits, isWorkbenchDocument, settingsStorage, setupConfig, downloadPages, workbenchHost, workbenchOrigin, workbenchScheme, workbenchUrl } from '../config/constants';
import { agentChanged, fullscreenChanged, terminalOutput, workbenchChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import type { IpcHandlers } from './ipc';

// The Markdown parser is WebAssembly, which 'wasm-unsafe-eval' lets compile without allowing eval.
const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src 'self'; form-action 'none'";
/** Mermaid styles its drawing inline, so it has a page that may do that and can load nothing but its own scripts. */
const diagramCsp = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
/** A page an agent drew: its scripts run, sandboxed to no origin, and it loads nothing. */
const visualCsp = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
const framePolicies: Record<string, string> = { '/diagram.html': diagramCsp, '/visual.html': visualCsp };
protocol.registerSchemesAsPrivileged([{ scheme: workbenchScheme, privileges: { standard: true, secure: true } }]);
app.setName('Yokai');
const appIcon = path.join(app.getAppPath(), 'assets', 'yokai.png');
const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);
const storage = new WorkbenchDatabase(path.join(app.getPath('userData'), 'workbench'));
const projects = new ProjectStore(storage);
const folderTrust = new FolderTrust(path.join(app.getPath('userData'), 'trusted-folders.json'));
/** Empty folders Yokai made itself, to ask an agent what it offers without running it in anyone's files. */
const ownFolders = new Set<string>();

let window: BrowserWindow | undefined;
let quitting = false;
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
const operations = new Map<string, AbortController>();
const settings = new SettingsStore(path.join(app.getPath('userData'), ...settingsStorage.location));
const dataFolder = path.join(app.getPath('userData'), 'workbench');
const logFolder = path.join(app.getPath('userData'), 'logs');
const preferences = new PreferencesStore(path.join(dataFolder, 'preferences.json'));
const log = createLog(logFolder);
const agentTools: ToolRegistry = {
  list: () => manager.snapshot().tools,
  invoke: (id, input, signal) => manager.tool(id, input, signal),
};
/** What local models are offered: nothing, when the person turned their tools off. */
const localTools: ToolRegistry = {
  list: () => preferences.get().localTools ? agentTools.list() : [],
  invoke: agentTools.invoke,
};
/** An agent not offered extension tools still gets Yokai's own, `show_html`. */
const noTools: ToolRegistry = { list: () => [], invoke: agentTools.invoke };
const localAdapters = { ollama, lmstudio: lmStudio };
function nativeProvider(provider: NativeAgentProvider, { enabled, configured, model, port }: SettingsSnapshot['local'][NativeAgentProvider]) {
  if (!enabled || !configured) return undefined;
  const adapter = localAdapters[provider](model, port);
  return {
    model: { id: model, name: model },
    create: (previousTurns: Parameters<typeof nativeThread>[2], summary: NonNullable<Parameters<typeof nativeThread>[4]>,
      helper?: Parameters<typeof nativeThread>[5]) => nativeThread(adapter, localTools, previousTurns, provider, summary, helper),
    async generateTitle(prompt: string, signal: AbortSignal) {
      const result = await adapter.reply([{ role: 'user', text: prompt }], [], { signal, emitText: () => {} });
      return result.calls?.length ? undefined : result.text;
    },
  };
}
interface AdapterStart {
  executable: string;
  workspace: string;
  roots: string[];
  modelsChanged: Parameters<ExternalAgentFactory>[2];
  model?: string;
  tools?: ToolRegistry;
  settings: Parameters<ExternalAgentFactory>[5];
  textOnly: boolean;
  /** These are the person's folders, which they trusted, rather than one of Yokai's own. */
  trusted: boolean;
}

const externalAdapters: Record<ExternalAgentProvider, (start: AdapterStart) => ReturnType<ExternalAgentFactory>> = {
  grok: (s) => grokAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings, s.trusted),
  codex: (s) => codexAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings, s.textOnly, s.trusted),
  claude: (s) => claudeAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings, s.textOnly),
  cursor: (s) => cursorAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings),
};
const activeProviders: Partial<Record<ExternalAgentProvider, {
  executable: string; controller: AbortController; factory: ExternalAgentFactory;
}>> = {};
type ModelPreview = Actions['listAgentModels']['result'];
const catalogs = {
  grok: { models: new Map<string | undefined, ModelPreview>() },
  codex: { models: new Map<string | undefined, ModelPreview>() },
  claude: { models: new Map<string | undefined, ModelPreview>() },
  cursor: { models: new Map<string | undefined, ModelPreview>() },
} satisfies Record<ExternalAgentProvider, unknown>;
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
  catalogs[provider].models.clear();

  if (!executable) {
    delete activeProviders[provider];
    return undefined;
  }
  const factory: ExternalAgentFactory = (workspace, roots, modelsChanged, model, purpose, settings) => {
    const trusted = !folderTrust.untrusted([workspace, ...roots]).length;
    // Every way of starting a thread asks first. This stops one that does not.
    if (!trusted && !purpose && !ownFolders.has(workspace)) {
      throw new YokaiError('FORBIDDEN', 'Yokai starts agents only in folders you trust.');
    }
    return Object.assign(externalAdapters[provider]({ executable, workspace, roots, modelsChanged, model,
      tools: purpose ? undefined : preferences.get().shareTools ? agentTools : noTools, settings, textOnly: Boolean(purpose), trusted }), { executable });
  };
  activeProviders[provider] = { executable, controller: new AbortController(), factory };
  return factory;
}

function requireExternalProvider(provider: ExternalAgentProvider) {
  const active = activeProviders[provider];
  if (!active) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
  return active;
}

const agentFeed = createAgentFeed((update) => {
  const contents = window?.webContents;
  if (contents && !contents.isDestroyed() && isWorkbenchDocument(contents.getURL())) contents.send(agentChanged, update);
}, desktopLimits.agentUpdateDelayMs);

function createAgents(config: Awaited<ReturnType<SettingsStore['load']>>) {
  return new AgentSessions(mockAgent, (snapshot) => {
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

function showNotification(title: string, body: string) {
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

function applyPreferences() {
  nativeTheme.themeSource = preferences.get().theme;
  if (agents) showActivity(agents.snapshot().sessions);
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
    const agreed = await confirmOver(owner, {
      title: `Trust ${candidate.manifest.name}?`,
      details: [`${candidate.manifest.id}  •  ${candidate.manifest.version}`, candidate.root],
      body: 'Allow this folder to run code with your user account until Yokai exits. Only continue if you trust its contents.',
      confirm: 'Trust for this session',
    });
    if (agreed && !owner.isDestroyed() && !quitting) manager.installTrusted(candidate);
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
  const models = knownCatalog(provider, projectId)?.options;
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

function cachedAgentCatalog(provider: ExternalAgentProvider, projectId?: string) {
  // The persisted cache is scoped to the executable and project, not the signed-in account.
  if (provider === 'codex') return;
  return actionSchemas.listAgentModels.result.safeParse(readCachedCatalog(provider, projectId)).data;
}

/** A project whose list has not been read yet starts from the one read outside any project. The agent checks the choice again. */
function knownCatalog(provider: ExternalAgentProvider, projectId?: string): ModelPreview | undefined {
  return catalogs[provider].models.get(projectId) ?? cachedAgentCatalog(provider, projectId)
    ?? (projectId ? knownCatalog(provider) : undefined);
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

/** Asks once for each folder before any agent runs in it. */
async function trustFolders(roots: readonly string[]) {
  const unknown = folderTrust.untrusted(roots);
  if (!unknown.length) return true;
  const owner = window;
  if (!owner || quitting) return false;
  if (choosingPath) throw new YokaiError('BUSY', 'A dialog is already open.');
  choosingPath = true;
  try {
    const several = unknown.length > 1;
    const agreed = await confirmOver(owner, {
      title: several ? `Trust these ${unknown.length} folders?` : `Trust ${path.basename(unknown[0]!)}?`,
      details: unknown,
      body: 'Agents you start here, and Git actions you take, can run the folder’s own settings, hooks and MCP servers with your user account. ' +
        'Yokai asks once for each folder, for every provider. Only continue if you trust its contents.',
      confirm: several ? 'Trust folders' : 'Trust folder',
    });
    if (!agreed || owner.isDestroyed() || quitting) return false;
    await folderTrust.trust(unknown);
    return true;
  } finally {
    choosingPath = false;
  }
}

async function requireTrustedRoots(roots: readonly string[]) {
  if (!await trustFolders(roots)) throw new YokaiError('FORBIDDEN', 'Yokai starts agents only in folders you trust.');
}

/**
 * Reads what an agent offers in these folders. Folders that are missing or not yet trusted are replaced by an
 * empty one, so looking at a list never runs a project's settings and never asks.
 */
async function withReadableRoots<T>(roots: string[] | undefined, read: (roots: string[]) => Promise<T>) {
  if (roots?.length && !folderTrust.untrusted(roots).length) return read(roots);
  const temporary = await mkdtemp(path.join(tmpdir(), 'yokai-agent-discovery-'));
  let folder: string | undefined;
  try {
    folder = await realpath(temporary);
    ownFolders.add(folder);
    return await read([folder]);
  } finally {
    if (folder) ownFolders.delete(folder);
    await rm(temporary, { recursive: true, force: true }).catch(() => {});
  }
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
  agents: () => settings.snapshot().external,
  ports: () => {
    const { local } = settings.snapshot();
    return { ollama: local.ollama.port, lmstudio: local.lmstudio.port };
  },
  onChanged: setupChanged,
});

/** Starts using what was just installed without a restart. */
async function setupChanged(provider: ProviderId, kind: SetupJobKind) {
  if (quitting) return;
  if (kind === 'model') {
    const { local, loadError } = settings.snapshot();
    if (local.ollama.model || local.ollama.modelOverride || loadError) return;
    const snapshot = await settings.setLocal({ provider: 'ollama', model: setupConfig.ollamaModel });
    agents.setNativeProvider('ollama', nativeProvider('ollama', snapshot.local.ollama));
  } else if (kind === 'install') {
    const agent = externalAgentProvider.parse(provider);
    const { external, loadError } = settings.snapshot();
    const stale = external[agent].custom && !external[agent].available && !loadError;
    await applyExternalSettings(agent, stale ? settings.setExecutable(agent) : Promise.resolve(settings.snapshot()));
  }
}

/** Every install and update is confirmed here, where the workbench page cannot answer for the person. */
async function confirmSetup(confirmation: Parameters<typeof confirmOver>[1], start: () => ReturnType<ProviderSetup['snapshot']>) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (choosingPath) throw new YokaiError('BUSY', 'Another dialog is open.');
  choosingPath = true;
  try {
    const agreed = await confirmOver(owner, confirmation);
    if (!agreed || owner.isDestroyed() || quitting) return await setup.snapshot();
    return await start();
  } finally {
    choosingPath = false;
  }
}

async function installProvider(provider: ExternalAgentProvider) {
  const { external } = settings.snapshot();
  if (external[provider].overridden || external[provider].available) {
    throw new YokaiError('FORBIDDEN', 'Yokai cannot install this provider here.');
  }
  return confirmSetup({
    title: `Install ${agentProviderNames[provider]}?`,
    details: [setup.installCommand(provider)],
    body: 'Yokai downloads this script from the vendor and runs it with your account’s access. It can change at any time.',
    confirm: 'Install',
  }, () => setup.install(provider));
}

function installModel() {
  return confirmSetup({
    title: `Download ${setupConfig.ollamaModel} with Ollama?`,
    details: [`ollama pull ${setupConfig.ollamaModel}`],
    body: 'The download is a few gigabytes.',
    confirm: 'Download',
  }, () => setup.installModel());
}

function updateProviders(providers: ExternalAgentProvider[]) {
  const waiting = setup.updates().updates.filter(({ provider }) => providers.includes(provider));
  if (waiting.length === 0) throw new YokaiError('NOT_FOUND', 'There is no update to install.');
  const [first] = waiting;
  return confirmSetup({
    title: waiting.length === 1 ? `Update ${agentProviderNames[first!.provider]}?` : `Update ${waiting.length} providers?`,
    details: waiting.map(({ command }) => command),
    body: waiting.length === 1 ? 'The command runs with your account’s access.' : 'Each command runs with your account’s access.',
    confirm: waiting.length === 1 ? 'Update' : 'Update all',
  }, () => setup.update(waiting.map(({ provider }) => provider)));
}

/** Looks for updates when Yokai starts and once a day, while the person wants to be told. */
function watchForUpdates() {
  if (process.env[setupConfig.checkEnv] === 'off') return;
  const check = () => { if (!quitting && preferences.get().notifyUpdates) void setup.check(); };
  check();
  setInterval(check, setupConfig.checkEveryMs).unref();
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

/** A dialog of the app's own about its data, one at a time with every other dialog. */
async function withDialog<T>(invoke: (owner: BrowserWindow) => Promise<T>) {
  const owner = window;
  if (!owner || owner.isDestroyed() || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (choosingPath) throw new YokaiError('BUSY', 'Another dialog is open.');
  choosingPath = true;
  try {
    return await invoke(owner);
  } finally {
    choosingPath = false;
  }
}

async function folderBytes(folder: string) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  const sizes = await Promise.all(entries.filter((entry) => entry.isFile())
    .map((entry) => stat(path.join(entry.parentPath, entry.name)).then(({ size }) => size, () => 0)));
  return sizes.reduce((total, size) => total + size, 0);
}

/** Tokens of the extensions loaded in this run. The Keychain cannot be listed by extension otherwise. */
async function savedTokens() {
  if (process.platform !== 'darwin') return [];
  const declared = manager.snapshot().extensions.filter(({ credentialEndpoint }) => credentialEndpoint);
  const saved = await Promise.all(declared.map(async ({ id, name }) => {
    const scope = manager.credentialScope(id);
    return await credentials.has(scope) ? { id, name, endpoint: scope.endpoint } : undefined;
  }));
  return saved.filter((entry) => entry !== undefined);
}

/** Versions and what is available. No paths, prompts, replies or tokens. */
async function diagnostics() {
  const { external, local } = settings.snapshot();
  const state = agents.snapshot();
  return [
    `Yokai ${app.getVersion()}`,
    `Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}`,
    `${process.platform} ${process.arch} ${process.getSystemVersion()}`,
    ...externalAgentProvider.options.map((provider) => `${agentProviderNames[provider]}: ${!external[provider].enabled ? 'off'
      : external[provider].available ? 'available' : 'not found'}`),
    ...Object.entries(local).map(([provider, { enabled, configured }]) =>
      `${agentProviderNames[provider as NativeAgentProvider]}: ${!enabled ? 'off' : configured ? 'configured' : 'no model'}`),
    `Projects: ${(await projects.list()).length}`,
    `Threads: ${state.sessions.length}`,
    ...(state.historyError ? [`History: ${state.historyError}`] : []),
  ].join('\n');
}

const quitQuestion = {
  title: 'Quit Yokai?', body: 'A turn is still running. Quitting stops it.', details: [], confirm: 'Quit', danger: true,
};
let quitConfirmed = false;
let askingToQuit = false;

function quitNeedsAnswer() {
  return !quitConfirmed && preferences.get().confirmQuit && Boolean(window) && Boolean(agents) && running(agents.snapshot().sessions) > 0;
}

async function askToQuit() {
  const owner = window;
  if (!owner || askingToQuit) return;
  askingToQuit = true;
  try {
    if (!await confirmOver(owner, quitQuestion)) return;
    quitConfirmed = true;
    app.quit();
  } finally {
    askingToQuit = false;
  }
}

async function updateExtensionCredential({ id, action }: Actions['updateExtensionCredential']['args']) {
  ensureSettingsWritable();
  const owner = window;
  if (!owner || owner.isDestroyed()) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (process.platform !== 'darwin') throw new YokaiError('FORBIDDEN', 'Extension credentials are available on macOS.');
  if (choosingPath) throw new YokaiError('BUSY', 'Another dialog is open.');
  const scope = manager.credentialScope(id);
  choosingPath = true;
  try {
    let token: string | null = null;
    if (action === 'set') {
      token = await promptForCredential(scope, credentialPrompts.signal);
      if (token === null) return null;
    } else {
      const agreed = await confirmOver(owner, {
        title: `Remove the saved token for ${id}?`, details: [scope.endpoint], confirm: 'Remove token', danger: true,
      });
      if (!agreed) return null;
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

const workspaceRoots = (scope: WorkspaceScope) => withWorkspace(scope, async (roots) => roots);

/** The folders agents are working in now. */
async function runningRoots() {
  const found = await Promise.all(agents.runningSessions().map((sessionId) => workspaceRoots({ kind: 'thread', sessionId }).catch(() => [])));
  return found.flat();
}

async function gitRepository(scope: WorkspaceScope, folder: string, signal: AbortSignal) {
  return findRepository(await workspaceRoots(scope), folder, signal);
}

function withWorkspace<T>(scope: WorkspaceScope, inspect: (roots: string[]) => Promise<T>) {
  const workspace = scope.kind === 'project' ? { projectId: scope.projectId, standaloneRoot: undefined } : agents.workspace(scope.sessionId);
  return workspace.projectId
    ? projects.withSourceFolders(workspace.projectId, (folders) => inspect(folders.map(({ root }) => root)))
    : inspect(workspace.standaloneRoot ? [workspace.standaloneRoot] : []);
}

const handlers: IpcHandlers = {
  getPreferences: async () => preferences.get(),
  setPreferences: async (patch) => {
    ensureSettingsWritable();
    const saved = await preferences.set(patch);
    applyPreferences();
    if (patch.notifyUpdates && process.env[setupConfig.checkEnv] !== 'off') void setup.check();
    return saved;
  },
  resetPreferences: () => withDialog(async (owner) => {
    const agreed = await confirmOver(owner, {
      title: 'Reset all settings?', details: [], confirm: 'Reset settings', danger: true,
      body: 'Every preference goes back to its default. Threads, projects, provider setup and saved tokens are kept.',
    });
    if (!agreed) return null;
    const saved = await preferences.reset();
    applyPreferences();
    return saved;
  }),
  listTrustedFolders: async () => folderTrust.list(),
  revokeTrustedFolder: async ({ folder }) => {
    ensureSettingsWritable();
    await folderTrust.revoke(folder);
    await agents.releaseFolder(folder);
    return folderTrust.list();
  },
  getAppInfo: async () => ({ version: app.getVersion(), dataBytes: await folderBytes(dataFolder), savedTokens: await savedTokens() }),
  showFolder: async ({ target }) => {
    const folder = target === 'data' ? dataFolder : logFolder;
    await mkdir(folder, { recursive: true });
    const failure = await shell.openPath(folder);
    if (failure) throw new YokaiError('INTERNAL', 'Could not open the folder.');
    return null;
  },
  exportThreads: () => withDialog(async (owner) => {
    const choice = await dialog.showOpenDialog(owner, {
      title: 'Export threads', buttonLabel: 'Export here', properties: ['openDirectory', 'createDirectory'],
    });
    const [parent] = choice.filePaths;
    if (choice.canceled || !parent || quitting) return null;
    const { sessions } = agents.snapshot();
    let folder: string;
    try {
      folder = await exportThreads(parent, sessions);
    } catch {
      throw new YokaiError('INTERNAL', 'Could not write the threads to that folder.');
    }
    shell.showItemInFolder(folder);
    return { count: sessions.length };
  }),
  deleteAllThreads: () => withDialog(async (owner) => {
    const count = agents.snapshot().sessions.length;
    if (!count) return { count };
    const busy = () => {
      if (running(agents.snapshot().sessions)) throw new YokaiError('BUSY', 'Stop or finish running turns first.');
    };
    busy();
    const agreed = await confirmOver(owner, {
      title: count === 1 ? 'Delete 1 thread?' : `Delete all ${count} threads?`, details: [], confirm: 'Delete threads', danger: true,
      body: 'The threads and their saved messages are permanently deleted. Project files stay on disk.',
    });
    if (!agreed || quitting) return null;
    busy();
    await agents.deleteMany(agents.snapshot().sessions.map(({ id }) => id), (id) => {
      history.remove(id);
      terminals.closeSession(id);
    });
    return { count };
  }),
  copyDiagnostics: async () => { await clipboard.writeText(await diagnostics()); return null; },
  testNotification: async () => {
    if (!Notification.isSupported()) throw new YokaiError('FORBIDDEN', 'This system does not support notifications.');
    showNotification('Yokai', 'This is a test notification.');
    return null;
  },
  openInEditor: (args) => withWorkspace(args.scope, async (roots) => {
    const { filename } = workspacePath(roots, args.path);
    if (await realpath(filename).catch(() => undefined) !== filename || !(await stat(filename)).isFile()) {
      throw new YokaiError('NOT_FOUND', 'This file is unavailable.');
    }
    const editor = args.editor ?? preferences.get().editor;
    if (editor === 'folder') shell.showItemInFolder(filename);
    else await openInEditor(editor, filename, (target) => shell.showItemInFolder(target));
    return null;
  }),
  listEditors: async () => Promise.all((await installedEditors()).map(async ({ id, path: location }) => {
    // A thumbnail of an app is its own icon on macOS and Windows; getFileIcon gives only a generic one for a macOS app.
    const image = await (process.platform === 'linux' ? app.getFileIcon(location) : nativeImage.createThumbnailFromPath(location, { width: 64, height: 64 })).catch(() => undefined);
    return { id, icon: image && !image.isEmpty() ? image.resize({ width: 64, height: 64 }).toDataURL() : undefined };
  })),
  updateAgentSession: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.organize(args);
    return null;
  },
  queueAgentPrompt: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.queue(args);
    return null;
  },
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
  installProvider: ({ provider }) => installProvider(provider),
  signInProvider: ({ provider }) => {
    ensureSettingsWritable();
    return setup.signIn(provider);
  },
  installModel: () => installModel(),
  updateProviders: ({ providers }) => updateProviders(providers),
  cancelSetup: () => setup.cancel(),
  checkProviderUpdates: async () => {
    ensureSettingsWritable();
    await setup.check();
    return setup.snapshot();
  },
  getProviderUpdates: async () => setup.updates(),
  copyInstallCommand: async ({ provider }) => {
    await clipboard.writeText(setup.installCommand(provider));
    return null;
  },
  openDownloadPage: async ({ provider }) => {
    await shell.openExternal(downloadPages[provider]);
    return null;
  },
  agentSnapshot: async () => {
    agentFeed.flush();
    return agentView(agents.snapshot());
  },
  copyReplyCode: async ({ code }) => { await clipboard.writeText(code); return null; },
  openReplyLink: async ({ url }) => { await shell.openExternal(new URL(url).href); return null; },
  readActivityFile: (args) => run(args.requestId, async (signal) => {
    const line = agents.activityFile(args);
    return withWorkspace({ kind: 'thread', sessionId: args.sessionId }, async (roots) => {
      const file = await readActivityFile(roots, args.path, signal);
      return { ...file, line, ancestors: workspaceAncestors(roots, file.path) };
    });
  }),
  readTurnDetails: (args) => run(args.requestId, async () => agents.turnDetails(args)),
  readTurnVisual: (args) => run(args.requestId, async () => agents.turnVisual(args)),
  readTurnImage: (args) => run(args.requestId, async (signal) => {
    const image = agents.turnImage(args);
    // Cursor saves the pictures it makes in its own project folder, not in the workspace.
    const cursorProjects = path.join(process.env[cursorAcp.configEnv] || path.join(homedir(), '.cursor'), 'projects');
    return withWorkspace({ kind: 'thread', sessionId: args.sessionId }, async (roots) => {
      const saved = await realpath(cursorProjects).catch(() => undefined);
      return readImageFile(saved ? [...roots, saved] : roots, image, signal);
    });
  }),
  readReplyImage: (args) => run(args.requestId, (signal) =>
    withWorkspace({ kind: 'thread', sessionId: args.sessionId }, (roots) => readImageFile(roots, args.path, signal))),
  fetchReplyImage: (args) => run(args.requestId, (signal) => fetchWebImage(args.url, signal)),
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
  readRepositories: ({ scope, requestId }) => run(requestId, async (signal) =>
    readRepositories(await workspaceRoots(scope), await runningRoots(), signal)),
  readGitBranches: ({ scope, folder, requestId }) => run(requestId, async (signal) =>
    readBranches((await gitRepository(scope, folder, signal)).folder, signal)),
  readGitHistory: ({ scope, folder, requestId }) => run(requestId, async (signal) =>
    readHistory((await gitRepository(scope, folder, signal)).folder, signal)),
  runGitAction: ({ scope, folder, action, requestId }) => run(requestId, async (signal) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const roots = await workspaceRoots(scope);
    const repository = await findRepository(roots, folder, signal);
    if (action.type === 'openPullRequest') {
      await shell.openExternal(await pullRequestUrl(repository.folder, signal));
      return { outcome: 'done' as const };
    }
    // Writing runs the repository's hooks, filters and remote helpers.
    if (action.type !== 'init' && !await trustFolders([repository.folder])) {
      throw new YokaiError('FORBIDDEN', 'Yokai changes repositories only in folders you trust.');
    }
    if (blockedWhileRunning.has(action.type)) {
      const state = await readRepositories(roots, await runningRoots(), signal);
      if (state.find((entry) => entry.folder === folder)?.busy) throw new YokaiError('BUSY', 'Stop the agent working in this folder first.');
    }
    return runGitAction(repository, action, (filename) => shell.trashItem(filename), signal);
  }),
  writeCommitMessage: ({ sessionId, folder, paths, requestId }) => run(requestId, async (signal) => {
    const repository = await gitRepository({ kind: 'thread', sessionId }, folder, signal);
    return agents.writeCommitMessage(sessionId, await commitDiff(repository, paths, signal), signal);
  }),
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
    grok: knownCatalog('grok', projectId),
    codex: knownCatalog('codex', projectId),
    claude: knownCatalog('claude', projectId),
    cursor: knownCatalog('cursor', projectId),
  }),
  listAgentCommands: ({ requestId, provider, projectId }) => runExternal(requestId, provider, async (_executable, signal) =>
    withReadableRoots(projectId ? await projects.workspaces(projectId) : undefined, async (roots) => {
      signal.throwIfAborted();
      return agents.discoverCommands(provider, roots, signal);
    })),
  listAgentModels: ({ requestId, provider, projectId }) => runExternal(requestId, provider, async (executable, signal) => {
    const { models: cachedModels } = catalogs[provider];
    return withReadableRoots(projectId ? await projects.workspaces(projectId) : undefined, async ([workspace, ...additionalRoots]) => {
      if (!workspace) throw new YokaiError('NOT_FOUND', 'This project is unavailable.');
      signal.throwIfAborted();
      const models = provider === 'grok' ? await previewGrok(executable, signal)
        : provider === 'codex' ? await previewCodex(executable, workspace, signal)
        : provider === 'cursor' ? await previewCursor(executable, workspace, signal)
        : await claudeCatalog(loadClaudeSdk, executable, workspace, additionalRoots, signal);
      signal.throwIfAborted();
      const catalog = actionSchemas.listAgentModels.result.parse(models);
      cachedModels.set(projectId, catalog);
      if (provider !== 'codex') saveCatalog(provider, executable, catalog, projectId);
      return catalog;
    });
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
    let known: string[] | undefined;
    if (projectId) known = await projects.workspaces(projectId);
    else if (standaloneRoot) {
      if (await realpath(standaloneRoot) !== standaloneRoot) throw new YokaiError('NOT_FOUND', 'This workspace is unavailable.');
      known = [standaloneRoot];
    }
    return withReadableRoots(known, async ([workspace, ...additionalRoots]) => {
      if (!workspace) throw new YokaiError('NOT_FOUND', 'This workspace is unavailable.');
      signal.throwIfAborted();
      const threadExecutable = thread?.provider === provider ? agents.threadExecutable(thread.id) : undefined;
      const previewExecutable = threadExecutable ?? executable;
      if (provider === 'grok') return modelSettingsFromCatalog(await previewGrok(previewExecutable, signal, modelId), modelId);
      if (provider === 'cursor') return modelSettingsFromCatalog(await previewCursor(previewExecutable, workspace, signal, modelId), modelId);
      if (provider === 'codex') {
        return modelSettingsFromCatalog(await previewCodex(previewExecutable, workspace, signal, modelId), modelId);
      }
      return modelSettingsFromCatalog(await claudeCatalog(loadClaudeSdk, previewExecutable, workspace, additionalRoots, signal, modelId), modelId);
    });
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
    // What was chosen for the project goes with it.
    const { projects: overrides, newThreadProject } = preferences.get();
    if (overrides[id] || newThreadProject === id) {
      await preferences.set({
        projects: Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== id)),
        ...(newThreadProject === id && { newThreadProject: 'last' as const }),
      }).catch(() => {});
    }
    return null;
  },
  createAgentSession: async ({ provider, projectId, firstPrompt, attachments, modelId, modelSettings, planMode, access }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const external = isExternalAgent(provider) ? requireExternalProvider(provider) : undefined;
    const model = requestedModel(provider, modelId, projectId);
    const roots = await agentRoots(provider, projectId);
    if (!roots || quitting || external && !await trustFolders(roots)) return null;
    external?.controller.signal.throwIfAborted();
    const sessionId = agents.create(provider, roots, projectId, model, modelSettings);
    if (access) agents.setAccess({ sessionId, access });
    if (firstPrompt || attachments) agents.send({ sessionId, prompt: firstPrompt ?? '', scenario: 'reply', planMode, ...(attachments && { attachments }) });
    return sessionId;
  },
  forkAgentSession: ({ requestId, sessionId, turnId }) => {
    const provider = agents.snapshot().sessions.find(({ id }) => id === sessionId)?.provider;
    if (!provider || !isExternalAgent(provider)) throw new YokaiError('FORBIDDEN', 'This reply cannot be forked.');
    return runExternal(requestId, provider, (_executable, signal) => agents.fork(sessionId, turnId, async (roots, projectId) => {
      await validateAgentRoots(roots, projectId);
      await requireTrustedRoots(roots);
    }, signal));
  },
  resumeAgentSession: async ({ sessionId }) => {
    const owner = window;
    await agents.resume(sessionId, async (roots, projectId) => {
      if (quitting || !owner || window !== owner || owner.isDestroyed()) {
        throw new YokaiError('CANCELLED', 'Workbench is closing');
      }
      await validateAgentRoots(roots, projectId);
      await requireTrustedRoots(roots);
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
        await requireTrustedRoots(roots);
        return roots;
      }, async (roots, projectId) => {
        if (quitting || !owner || window !== owner || owner.isDestroyed()) throw new YokaiError('CANCELLED', 'Workbench is closing');
        await validateAgentRoots(roots, projectId);
      });
    } else agents.send(args);
    return null;
  },
  setAgentAccess: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    agents.setAccess(args);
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
      if (external && roots && !await trustFolders(roots)) return undefined;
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
  const files = ['index.html', 'confirm.html', 'diagram.html', 'visual.html', ...assets.filter((file) => file.isFile()).map((file) => `assets/${file.name}`)];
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
      headers: { 'Content-Type': asset.type, 'Content-Security-Policy': framePolicies[url.pathname] ?? csp, 'X-Content-Type-Options': 'nosniff', 'X-DNS-Prefetch-Control': 'off' },
    });
  });
}

async function createWindow() {
  const owner = new BrowserWindow({
    width: 1180, height: 770, minWidth: 720, minHeight: 520, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f0f0f' : '#fbfbfb',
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
  if (!primary) return;
  app.dock?.setIcon(appIcon);
  const [, providers] = await Promise.all([
    storage.initialize().catch(() => {}), settings.load(), folderTrust.load(), preferences.load(),
  ]);
  applyPreferences();
  log(`Yokai ${app.getVersion()} started.`);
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
  quitting = true;
  credentialPrompts.abort();
  terminals.dispose();
  void Promise.allSettled([cancelOperations(true), manager.shutdown(), setup.dispose().then(() => settings.flush()), preferences.flush(), credentialWrite])
    .then(() => history.flush()).finally(() => { storage.close(); app.quit(); });
});
