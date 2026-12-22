/** Every operation the window can ask for. */
import path from 'node:path';
import { mkdir, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { app, clipboard, dialog, nativeImage, Notification, shell } from 'electron';
import { agentView } from '../agents/agent-view';
import { previewGrok } from '../agents/grok-adapter';
import { previewCursor } from '../agents/cursor-adapter';
import { previewCodex } from '../agents/codex-models';
import { claudeCatalog } from '../agents/claude-models';
import { loadClaudeSdk } from '../agents/claude-sdk';
import { listProjectSkills, readProjectSkill } from '../projects/project-skills';
import { readActivityFile, readImageFile, workspaceAncestors, workspacePath } from '../projects/activity-file';
import { fetchWebImage } from '../projects/web-image';
import { listWorkspaceDirectory } from '../projects/workspace-directory';
import { readWorkspaceChanges } from '../projects/workspace-changes';
import {
  blockedWhileRunning, commitDiff, findRepository, pullRequestUrl, readBranches, readHistory, readRepositories, runGitAction,
} from '../projects/workspace-git';
import { searchWorkspaceFiles } from '../projects/workspace-search';
import {
  actionSchemas, agentProviderNames, externalAgentProvider, isExternalAgent, modelSettingsFromCatalog, YokaiError,
} from '@yokai/workbench-contract';
import type { NativeAgentProvider } from '@yokai/workbench-contract';
import { running } from '../agents/attention';
import { exportThreads } from '../storage/thread-export';
import { installedEditors, openInEditor } from './editor';
import { confirmOver } from './confirmation-view';
import { cursorAcp, setupConfig, downloadPages } from '../config/constants';
import type { IpcHandlers } from './ipc';
import {
  dataFolder, ensureSettingsWritable, folderTrust, logFolder, preferences, projects, quitting, selectFolders, settings, storage,
  window, withDialog,
} from './runtime';
import { addExtension, manager, removeExtension, setExtensionEnabled, savedTokens, updateExtensionCredential, readView, runViewAction } from './extensions';
import { catalogs, knownCatalog, nativeProvider, requestedModel, requireExternalProvider, saveCatalog } from './providers';
import { agentFeed, agents, applyPreferences, history, showNotification } from './agents';
import { operations, run, runExternal } from './operations';
import {
  agentRoots, gitRepository, requireTrustedRoots, runningRoots, terminalFolder, terminals, trustFolders, validateAgentRoots,
  withReadableRoots, withWorkspace, workspaceRoots,
} from './workspaces';
import {
  applyExternalSettings, installModel, installProvider, pickAgentExecutable, refreshExternalProviders, setup, updateProviders,
} from './provider-settings';

async function folderBytes(folder: string) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  const sizes = await Promise.all(entries.filter((entry) => entry.isFile())
    .map((entry) => stat(path.join(entry.parentPath, entry.name)).then(({ size }) => size, () => 0)));
  return sizes.reduce((total, size) => total + size, 0);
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

export const handlers: IpcHandlers = {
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
    await setExtensionEnabled(id, enabled);
    return null;
  },
  removeExtension,
  updateExtensionCredential,
  command: ({ id, requestId }) => run(requestId, (signal) => manager.command(id, signal)),
  view: ({ id, scope, requestId }) => run(requestId, (signal) => readView(id, scope, signal)),
  viewAction: ({ id, scope, request, requestId }) => run(requestId, (signal) => runViewAction(id, scope, request, signal)),
  tool: ({ id, requestId, input }) => run(requestId, (signal) => manager.tool(id, input, signal, 'workbench')),
  cancel: async ({ requestId }) => {
    operations.get(requestId)?.abort();
    return null;
  },
};
