/** Every operation the window can ask for. */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdir, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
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
  blockedWhileRunning, commitDiff, exclusive, fetchDue, findRepository, pullRequestUrl, readBranches, readCommit, readHistory, readRepositories, runGitAction, within, workDiff,
} from '../projects/workspace-git';
import { readGitSetup } from '../projects/git-setup';
import { readAccounts } from '../git-providers/accounts';
import { countChanges } from '../projects/open-work';
import { searchWorkspaceFiles } from '../projects/workspace-search';
import { createWorktrees, packWork, removeWorktree, uncommittedFiles, unpackWork, worktreeRoots, worktreeState } from '../projects/worktree';
import type { Worktree } from '../projects/worktree';
import { devServerPlace, devServers, pruneDevServers, startDevServer, stopInWorktree } from './dev-servers';
import { prepareWorktrees } from '../projects/worktree-environment';
import { shellEnv } from '../terminal/terminals';
import { programPath } from './login-path';
import { forkPoint, mergeWorktree, readBase } from '../projects/worktree-merge';
import { movedTurns } from '../agents/moved-turns';
import { movedWorkBytes } from '@yokai/workbench-contract';
import { hostname } from 'node:os';
import { cloneRepository, repositoryKey } from '../projects/project-remote';
import { projectRemotes } from './project-remotes';
import { fromDevice } from './host';
import { relayed } from './remote/device-view';
import {
  agentProviderNames, externalAgentProvider, isExternalAgent, modelSettingsFromCatalog, offeredNativeAgents, YokaiError,
} from '@yokai/workbench-contract';
import { running } from '../agents/attention';
import { exportThreads } from '../storage/thread-export';
import { installedEditors, openInEditor } from './editor';
import { desktopHost, requireHost, withDialog } from './host';
import { machines, remote, sshSetup } from './remote-access';
import { cursorAcp, devServerToolLimits, setupConfig, downloadPages } from '../config/constants';
import type { IpcHandlers } from './receive';
import type { AgentProvider } from '@yokai/workbench-contract';
import { launch } from './launch';
import {
  dataFolder, ensureSettingsWritable, folderTrust, logFolder, preferences, projects, quitting, selectFolders, settings, storage, worktreeFolder, cloneFolder } from './runtime';
import { manageMcp } from './mcp';
import { pullRequests, requestsFolder, threadRequests } from './git-providers';
import { catalogs, knownCatalog, nativeProvider, requestedModel, requireExternalProvider } from './providers';
import { loadCatalog } from './model-catalogs';
import { agentFeed, agents, applyPreferences, history, showNotification, relay } from './agents';
import { operations, run, runExternal } from './operations';
import { previewUndo, redoTurns, undoTurns } from './undo';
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
  const { version, electron, chrome, systemVersion } = launch();
  return [
    `Yokai ${version}`,
    `Electron ${electron}, Chrome ${chrome}, Node ${process.versions.node}`,
    `${process.platform} ${process.arch} ${systemVersion}`,
    ...externalAgentProvider.options.map((provider) => `${agentProviderNames[provider]}: ${!external[provider].enabled ? 'off'
      : external[provider].available ? 'available' : 'not found'}`),
    ...offeredNativeAgents.map((provider) =>
      `${agentProviderNames[provider]}: ${!local[provider].enabled ? 'off' : local[provider].configured ? 'configured' : 'no model'}`),
    `Projects: ${(await projects.list()).length}`,
    `Threads: ${state.sessions.length}`,
    ...(state.historyError ? [`History: ${state.historyError}`] : []),
  ].join('\n');
}

/** Ends what runs in the side pane of a thread that is gone. */
function closePanes(sessionId: string) {
  terminals.closeSession(sessionId);
  void desktopHost()?.browse({ kind: 'close', sessionId }).catch(() => {});
}

const own: IpcHandlers = {
  getPreferences: async () => preferences.get(),
  setPreferences: async (patch) => {
    ensureSettingsWritable();
    const saved = await preferences.set(patch);
    applyPreferences();
    if (patch.notifyUpdates && process.env[setupConfig.checkEnv] !== 'off') void setup.check();
    return saved;
  },
  resetPreferences: () => withDialog(async (host) => {
    const agreed = await host.confirm({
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
  getAppInfo: async () => ({ version: launch().version, dataBytes: await folderBytes(dataFolder) }),
  showFolder: async ({ target }) => {
    const folder = target === 'data' ? dataFolder : logFolder;
    await mkdir(folder, { recursive: true });
    if (!await requireHost().host.openFolder(folder)) throw new YokaiError('INTERNAL', 'Could not open the folder.');
    return null;
  },
  exportThreads: () => withDialog(async (host, signal) => {
    const [parent] = (await host.chooseFolders({ title: 'Export threads', buttonLabel: 'Export here', create: true })) ?? [];
    if (!parent || signal.aborted || quitting) return null;
    const { sessions } = agents.snapshot();
    let folder: string;
    try {
      folder = await exportThreads(parent, sessions);
    } catch {
      throw new YokaiError('INTERNAL', 'Could not write the threads to that folder.');
    }
    await host.showInFolder(folder);
    return { count: sessions.length };
  }),
  deleteAllThreads: () => withDialog(async (host) => {
    const count = agents.snapshot().sessions.length;
    if (!count) return { count };
    const busy = () => {
      if (running(agents.snapshot().sessions)) throw new YokaiError('BUSY', 'Stop or finish running turns first.');
    };
    busy();
    const agreed = await host.confirm({
      title: count === 1 ? 'Delete 1 thread?' : `Delete all ${count} threads?`, details: [], confirm: 'Delete threads', danger: true,
      body: 'The threads and their saved messages are permanently deleted. Project files stay on disk.',
    });
    if (!agreed || quitting) return null;
    busy();
    await devServers.drop(() => false);
    await agents.deleteMany(agents.snapshot().sessions.map(({ id }) => id), (id) => {
      history.remove(id);
      closePanes(id);
    });
    return { count };
  }),
  copyDiagnostics: async () => { await requireHost().host.copyText(await diagnostics()); return null; },
  testNotification: async () => {
    if (!await showNotification('Yokai', 'This is a test notification.')) {
      throw new YokaiError('FORBIDDEN', 'This system does not support notifications.');
    }
    return null;
  },
  getRemoteAccess: async () => remote.status(),
  setRemoteAccess: ({ enabled }) => withDialog(async (host) => {
    ensureSettingsWritable();
    if (enabled && !remote.status().enabled && !await host.confirm({
      title: 'Turn on remote access?', details: [], confirm: 'Turn on',
      body: 'Devices on the same network as this Mac can reach the pairing page. A device you allow can do everything you can do here.',
    })) return remote.status();
    await remote.setEnabled(enabled);
    applyPreferences();
    return remote.status();
  }),
  startPairing: async () => remote.startPairing((name) => withDialog((host) => host.confirm({
    title: 'Allow this device?', details: [], confirm: 'Allow', cancel: 'Don’t allow',
    body: `“${name}” scanned your code. Until you remove it, it can run agents and commands on this Mac and change your files.`,
  }))),
  cancelPairing: async () => { remote.cancelPairing(); return null; },
  removeDevice: async ({ id }) => {
    remote.removeDevice(id);
    return remote.status();
  },
  listMachines: () => machineStatus(),
  setUpMachine: async ({ host, name }) => { sshSetup.start(host, name); return machineStatus(); },
  cancelMachineSetup: async () => { sshSetup.cancel(); return machineStatus(); },
  pairMachine: ({ link, name }) => machines.pair(link, name),
  cancelMachinePairing: async () => { machines.cancel(); return machineStatus(); },
  removeMachine: async ({ id }) => {
    await machines.remove(id);
    return machines.status();
  },
  listProjectRemotes: () => projectRemotes(),
  cloneProject: async ({ url }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const folder = await cloneRepository(url, cloneFolder);
    const staged = await projects.stage([folder], []);
    return (await projects.add(path.basename(folder), staged.map(({ id }) => id))).id;
  },
  machineProject: ({ machineId, projectId }) => relay.project(machineId, projectId),
  cloneToMachine: ({ machineId, projectId }) => relay.clone(machineId, projectId),
  previewThreadMove: async ({ sessionId }) => ({ files: await uncommittedFiles(await movedFolder(sessionId)) }),
  exportThread: async ({ sessionId }) => {
    const { title, provider, projectId, turns } = agents.movable(sessionId);
    const url = (await projectRemotes()).find((project) => project.projectId === projectId)?.url;
    if (!url) throw new YokaiError('INVALID_INPUT', 'This project has no Git remote, so its thread cannot be moved.');
    const work = await packWork(await movedFolder(sessionId), movedWorkBytes);
    return { title, provider, url, turns: movedTurns(turns), ...work };
  },
  importThread: async ({ thread: { url, title, provider, turns, commit, bundle } }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const project = (await projectRemotes()).find((item) => item.url && repositoryKey(item.url) === repositoryKey(url));
    if (!project) throw new YokaiError('NOT_FOUND', `Add the project of ${repositoryKey(url)} to this Mac first.`);
    const { projectId } = project;
    const roots = await agentRoots(provider, projectId);
    if (!roots || !await trustFolders(roots, { provider })) return null;
    const checkout = await unpackWork(roots[0]!, worktreeFolder, { commit, bundle }, turns[0]?.prompt, undefined, preferences.get().branchPrefix);
    return agents.adopt({ title, provider, projectId, turns }, [checkout], roots);
  },
  settleMovedThread: async ({ sessionId, to, turns }) => {
    await agents.markMoved(sessionId, to, turns);
    closePanes(sessionId);
    void pruneDevServers();
    return null;
  },
  moveThread: (args) => relay.move(args, { ...own, name: hostname().replace(/\.local$/, '').slice(0, 80) || 'another Mac' }),
  openInEditor: (args) => withWorkspace(args.scope, async (roots) => {
    const targets = args.path === undefined ? roots : [workspacePath(roots, args.path).filename];
    if (!targets.length) throw new YokaiError('NOT_FOUND', 'There is no folder to open.');
    for (const target of targets) {
      const found = await realpath(target).catch(() => undefined) === target ? await stat(target) : undefined;
      if (!(args.path === undefined ? found?.isDirectory() : found?.isFile())) {
        throw new YokaiError('NOT_FOUND', args.path === undefined ? 'This folder is unavailable.' : 'This file is unavailable.');
      }
    }
    const { host } = requireHost();
    const show = async () => { for (const target of targets) await host.showInFolder(target); };
    const chosen = args.editor ?? preferences.get().editor;
    // The system's text editor cannot open a folder.
    const editor = args.path === undefined && chosen === 'system' ? 'folder' : chosen;
    if (editor === 'folder') await show();
    else await openInEditor(editor, targets, show);
    return null;
  }),
  listEditors: async () => Promise.all((await installedEditors()).map(async ({ id, path: location }) =>
    ({ id, icon: await requireHost().host.appIcon(location) }))),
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
    await requireHost().host.copyText(setup.installCommand(provider));
    return null;
  },
  openDownloadPage: async ({ provider }) => {
    await requireHost().host.openLink(downloadPages[provider]);
    return null;
  },
  agentSnapshot: async () => {
    agentFeed.flush();
    return relay.merge(agentView(agents.snapshot()));
  },
  copyReplyCode: async ({ code }) => { await requireHost().host.copyText(code); return null; },
  openReplyLink: async ({ url }) => { await requireHost().host.openLink(new URL(url).href); return null; },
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
  readWorkspaceChanges: ({ scope, base, requestId }) => run(requestId, (signal) =>
    withWorkspace(scope, async (roots) => {
      const since = new Map<string, string>();
      const worktrees = base && scope.kind === 'thread' ? agents.workspace(scope.sessionId).worktrees : undefined;
      for (const worktree of worktrees ?? []) {
        const commit = await forkPoint(worktree, signal);
        if (commit) for (const root of roots) if (within(worktree.checkout, root)) since.set(root, commit);
      }
      return readWorkspaceChanges(roots, signal, since);
    })),
  readRepositories: ({ scope, requestId }) => run(requestId, async (signal) => {
    const found = await readRepositories(await workspaceRoots(scope), await runningRoots(), signal);
    const worktrees = scope.kind === 'thread' ? agents.workspace(scope.sessionId).worktrees : undefined;
    if (!worktrees) return found;
    const first = found.find(({ folder }) => folder === worktrees[0]?.checkout)?.branch;
    if (first && scope.kind === 'thread') agents.noteBranch(scope.sessionId, first);
    return Promise.all(found.map(async (entry) => {
      const worktree = worktrees.find(({ checkout }) => checkout === entry.folder);
      if (!worktree) return entry;
      const base = await readBase(worktree, signal);
      // A checkout's folder has a random name, so it goes by the folder it stands for.
      return { ...entry, name: path.basename(worktree.source), copied: true as const, ...(base && { base }) };
    }));
  }),
  readGitBranches: ({ scope, folder, requestId }) => run(requestId, async (signal) =>
    readBranches((await gitRepository(scope, folder, signal)).folder, signal)),
  readGitHistory: ({ scope, folder, requestId }) => run(requestId, async (signal) =>
    readHistory((await gitRepository(scope, folder, signal)).folder, signal)),
  readGitCommit: ({ scope, folder, hash, requestId }) => run(requestId, async (signal) =>
    readCommit(await gitRepository(scope, folder, signal), hash, signal)),
  readGitSetup: ({ requestId }) => run(requestId, (signal) => readGitSetup(signal)),
  readGitAccounts: ({ requestId }) => run(requestId, (signal) => readAccounts(signal)),
  fetchInBackground: ({ sessionId, requestId }) => run(requestId, async (signal) => {
    const { fetchMinutes } = preferences.get();
    if (quitting || !fetchMinutes) return false;
    // It never asks: a folder that is not trusted yet is left alone.
    return fetchDue(await workspaceRoots({ kind: 'thread', sessionId }), fetchMinutes, (folder) => !folderTrust.untrusted([folder]).length, signal);
  }),
  runGitAction: ({ scope, folder, action, requestId }) => run(requestId, async (signal) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const roots = await workspaceRoots(scope);
    const repository = await findRepository(roots, folder, signal);
    if (action.type === 'openPullRequest') {
      await requireHost().host.openLink(await pullRequestUrl(repository.folder, signal));
      return { outcome: 'done' as const };
    }
    // Writing runs the repository's hooks, filters and remote helpers.
    if (action.type !== 'init' && !await trustFolders([repository.folder], { action })) {
      throw new YokaiError('FORBIDDEN', 'Yokai changes repositories only in folders you trust.');
    }
    if (blockedWhileRunning.has(action.type)) {
      const state = await readRepositories(roots, await runningRoots(), signal);
      if (state.find((entry) => entry.folder === folder)?.busy) throw new YokaiError('BUSY', 'Stop the agent working in this folder first.');
    }
    if (action.type === 'merge') {
      const worktree = scope.kind === 'thread' && agents.workspace(scope.sessionId).worktrees?.find(({ checkout }) => checkout === repository.folder);
      if (!worktree) throw new YokaiError('INVALID_INPUT', 'Only a thread’s own worktree can be merged.');
      return mergeWorktree(worktree, action.squash, async (source) =>
        (await runningRoots()).some((root) => within(source, root) || within(root, source)), signal);
    }
    return runGitAction(repository, action, async (filename) => {
      try {
        await requireHost().host.trash(filename);
      } catch (error) {
        // A closed window or a cancellation says so itself.
        if (error instanceof YokaiError && error.code !== 'INTERNAL') throw error;
        throw new YokaiError('INTERNAL', 'Could not move the file to the Trash. It was not discarded.');
      }
    }, signal);
  }),
  readThreadWorktree: ({ sessionId, requestId }) => run(requestId, async () => {
    const worktrees = agents.workspace(sessionId).worktrees ?? [];
    return {
      repositories: await Promise.all(worktrees.filter(({ removed }) => !removed).map(async (worktree) =>
        ({ name: path.basename(worktree.source), ...await worktreeState(worktree) }))),
      others: Math.max(0, agents.sharingWorktree(sessionId).length - 1),
    };
  }),
  // Neither can be stopped half way, so quitting is all that is checked.
  removeWorktree: ({ sessionId, requestId }) => run(requestId, async () => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const { worktrees = [] } = agents.workspace(sessionId);
    const threads = agents.sharingWorktree(sessionId);
    await exclusive(worktrees.flatMap(({ source, checkout }) => [source, checkout]), async () => {
      // A dev server left running would write into the folder as it goes.
      if (!agents.runningSessions().some((id) => threads.includes(id))) await stopInWorktree(sessionId);
      await agents.removeWorktree(sessionId, () => { for (const id of threads) terminals.closeSession(id); });
    });
    return null;
  }),
  restoreWorktree: ({ sessionId, requestId }) => run(requestId, async (signal) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const { worktrees = [], folders = [], projectId } = agents.workspace(sessionId);
    if (!await trustFolders(worktrees.map(({ source }) => source), { action: { type: 'switch', branch: worktrees[0]?.branch ?? 'worktree' } })) {
      throw new YokaiError('FORBIDDEN', 'Yokai changes repositories only in folders you trust.');
    }
    await exclusive(worktrees.flatMap(({ source, checkout }) => [source, checkout]), async () =>
      agents.restoreWorktree(sessionId, signal, await environmentOf(projectId, folders, signal)));
    return null;
  }),
  writeCommitMessage: ({ sessionId, folder, paths, requestId }) => run(requestId, async (signal) => {
    const repository = await gitRepository({ kind: 'thread', sessionId }, folder, signal);
    if (paths) return agents.writeCommitMessage(sessionId, await commitDiff(repository, paths, signal), signal);
    const worktree = agents.workspace(sessionId).worktrees?.find(({ checkout }) => checkout === repository.folder);
    const since = worktree && await forkPoint(worktree, signal);
    if (!since) throw new YokaiError('INVALID_INPUT', 'Choose the files the message is for.');
    return agents.writeCommitMessage(sessionId, await workDiff(repository.folder, since, signal), signal);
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
  listAgentModels: ({ requestId, provider, projectId }) =>
    runExternal(requestId, provider, (executable, signal) => loadCatalog(provider, executable, signal, projectId)),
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
    const folders = await selectFolders('Select source folders', 'Add folders', { multiple: true, create: true });
    return folders ? projects.stage(folders, retainedIds) : null;
  },
  addProject: ({ name, folderIds, environment }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    return projects.add(name, folderIds, environment);
  },
  updateProject: async ({ id, folderIds, environment }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const saved = environment && await projects.setEnvironment(id, environment);
    if (environment && !environment.devServer) await devServers.drop(({ projectId }) => projectId !== id);
    if (!folderIds) return saved!;
    const project = await projects.update(id, folderIds, (roots) => agents.keepFolders(id, roots));
    void pruneDevServers();
    for (const { models } of Object.values(catalogs)) models.delete(id);
    return project;
  },
  removeProject: async ({ id }) => {
    await projects.remove(id);
    for (const { models } of Object.values(catalogs)) models.delete(id);
    agents.detachProject(id);
    void pruneDevServers();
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
  createAgentSession: ({ requestId = randomUUID(), provider, projectId, worktree, firstPrompt, attachments, modelId, modelSettings, planMode, access }) => run(requestId, async (stopped) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const external = isExternalAgent(provider) ? requireExternalProvider(provider) : undefined;
    const model = requestedModel(provider, modelId, projectId);
    const roots = await agentRoots(provider, projectId);
    if (!roots || quitting || external && !await trustFolders(roots, { provider })) return null;
    external?.controller.signal.throwIfAborted();
    const signal = external ? AbortSignal.any([stopped, external.controller.signal]) : stopped;
    const checkouts = worktree ? await createWorktrees(roots, worktreeFolder, firstPrompt, signal, await environmentOf(projectId, roots, signal), preferences.get().branchPrefix) : undefined;
    let sessionId: string;
    try {
      sessionId = agents.create(provider, worktreeRoots(roots, checkouts), projectId, model, modelSettings, checkouts, roots);
    } catch (error) {
      await Promise.all((checkouts ?? []).map(removeWorktree));
      throw error;
    }
    if (access) agents.setAccess({ sessionId, access });
    if (firstPrompt || attachments) agents.send({ sessionId, prompt: firstPrompt ?? '', scenario: 'reply', planMode, ...(attachments && { attachments }) });
    return sessionId;
  }),
  forkAgentSession: ({ requestId, sessionId, turnId }) => {
    const provider = agents.snapshot().sessions.find(({ id }) => id === sessionId)?.provider;
    if (!provider || !isExternalAgent(provider)) throw new YokaiError('FORBIDDEN', 'This reply cannot be forked.');
    return runExternal(requestId, provider, (_executable, signal) => agents.fork(sessionId, turnId, async (roots, projectId) => {
      await validateThread(sessionId, roots, projectId);
      await requireTrustedRoots(roots, { provider });
    }, signal));
  },
  resumeAgentSession: async ({ sessionId }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const { signal } = requireHost();
    await agents.resume(sessionId, async (roots, projectId) => {
      if (quitting || signal.aborted) {
        throw new YokaiError('CANCELLED', 'Workbench is closing');
      }
      await validateThread(sessionId, roots, projectId);
      await requireTrustedRoots(roots, { provider: agents.snapshot().sessions.find(({ id }) => id === sessionId)?.provider });
    });
    return null;
  },
  openTerminal: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const { slot } = args;
    if (slot === 'server') return devServers.open(await devServerPlace(args.sessionId), args);
    return terminals.open({ ...args, slot }, await terminalFolder(args.sessionId));
  },
  writeTerminal: async (args) => {
    const { slot } = args;
    if (slot === 'server') devServers.write((await devServerPlace(args.sessionId)).key, args.data);
    else terminals.write({ ...args, slot });
    return null;
  },
  resizeTerminal: async (args) => {
    const { slot } = args;
    if (slot === 'server') devServers.resize((await devServerPlace(args.sessionId)).key, args.cols, args.rows);
    else terminals.resize({ ...args, slot });
    return null;
  },
  clearTerminal: async ({ slot, sessionId }) => {
    if (slot !== 'server') terminals.clear({ sessionId, slot });
    return null;
  },
  // Closing the dev server's tab leaves it running.
  closeTerminal: async ({ slot, ...args }) => slot === 'server' ? {} : terminals.close({ ...args, slot }),
  readDevServer: async ({ sessionId }) => devServers.state((await devServerPlace(sessionId)).key),
  readDevServerOutput: async ({ sessionId }) => devServers.text((await devServerPlace(sessionId)).key, devServerToolLimits.output),
  startDevServer: async ({ sessionId }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    await startDevServer(sessionId);
    return null;
  },
  stopDevServer: async ({ sessionId }) => {
    await devServers.stop((await devServerPlace(sessionId)).key);
    return null;
  },
  deleteAgentSession: async ({ sessionId }) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const last = agents.sharingWorktree(sessionId).length === 1;
    if (last && !agents.runningSessions().includes(sessionId)) await stopInWorktree(sessionId);
    await agents.delete(sessionId, () => {
      history.remove(sessionId);
      // A shell in the worktree would be left in a folder that is gone.
      closePanes(sessionId);
    });
    void pruneDevServers();
    return null;
  },
  sendAgentPrompt: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    if (args.includeConversation) {
      await run(args.requestId!, (signal) => agents.sendWithConversation(args, (roots, projectId) => validateThread(args.sessionId, roots, projectId), signal));
    } else if (args.fromTranscript || agents.snapshot().sessions.some(({ id, contextLimitReached }) => id === args.sessionId && contextLimitReached)) {
      const { signal } = requireHost();
      await agents.continueFromTranscript(args, async (provider, projectId, standaloneRoot) => {
        if (signal.aborted) throw new YokaiError('CANCELLED', 'Workbench is closing');
        const external = requireExternalProvider(provider);
        const roots = await threadRoots(args.sessionId, provider, projectId, standaloneRoot);
        external.controller.signal.throwIfAborted();
        if (quitting || signal.aborted) throw new YokaiError('CANCELLED', 'Workbench is closing');
        if (!roots) throw new YokaiError('CANCELLED', 'Workspace selection was cancelled.');
        await requireTrustedRoots(roots, { provider });
        return roots;
      }, async (roots, projectId) => {
        if (quitting || signal.aborted) throw new YokaiError('CANCELLED', 'Workbench is closing');
        await validateThread(args.sessionId, roots, projectId);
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
  previewUndo: ({ sessionId, turnId, requestId }) => run(requestId, () => previewUndo(sessionId, turnId)),
  undoTurns: ({ sessionId, turnId, files, requestId }) => run(requestId, () => undoTurns(sessionId, turnId, files)),
  redoTurns: ({ sessionId, requestId }) => run(requestId, () => redoTurns(sessionId)),
  switchAgent: async (args) => {
    if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
    const { signal } = requireHost();
    await agents.switchAgent(args, async (projectId, standaloneRoot) => {
      const external = isExternalAgent(args.provider) ? requireExternalProvider(args.provider) : undefined;
      const model = requestedModel(args.provider, args.modelId, projectId);
      const roots = args.provider === 'mock' ? [] : await threadRoots(args.sessionId, args.provider, projectId, standaloneRoot);
      if (external && roots && !await trustFolders(roots, { provider: args.provider })) return undefined;
      external?.controller.signal.throwIfAborted();
      return roots && !quitting && !signal.aborted ? { roots, model } : undefined;
    });
    return null;
  },
  stopAgentWork: async (args) => { await agents.stopWork(args); return null; },
  steerAgentTurn: async (args) => { await agents.steer(args); return null; },
  stopAgentTurn: async (args) => { agents.stop(args); return null; },
  answerAgentApproval: async (args) => { agents.answer(args); return null; },
  answerAgentQuestion: async (args) => { agents.answerQuestion(args); return null; },
  mcp: manageMcp,
  readOpenWork: ({ projectId, requestId }) => run(requestId, async (signal) => {
    const roots = await workspaceRoots({ kind: 'project', projectId });
    const changes = await countChanges(roots, signal);
    return { ...(changes && { changes }), serverFailed: devServers.state(`${projectId}:${roots[0]}`).status === 'failed' };
  }),
  readFailedRequests: ({ projectId, requestId }) => run(requestId, async (signal) => pullRequests.failed(await requestsFolder({ kind: 'project', projectId }), signal)),
  readPullRequests: ({ scope, requestId }) => run(requestId, async (signal) => pullRequests.view(await requestsFolder(scope), signal)),
  runPullRequestAction: ({ scope, request, requestId }) =>
    run(requestId, async (signal) => pullRequests.action(await requestsFolder(scope), request, signal, scope?.kind === 'thread' ? scope.sessionId : undefined)),
  readPullRequestLink: ({ scope, url, requestId }) => run(requestId, async (signal) => threadRequests.describe(await requestsFolder(scope), url, signal)),
  showPullRequest: ({ scope, url, requestId }) => run(requestId, async (signal) => {
    const folder = await requestsFolder(scope);
    const number = folder && await threadRequests.numberOf(folder, url, signal);
    if (!number) return false;
    pullRequests.show(folder, number);
    return true;
  }),
  cancel: async ({ requestId }) => {
    operations.get(requestId)?.abort();
    return null;
  },
};

/** The paired Macs, and the one being set up over SSH. */
async function machineStatus() {
  const setup = sshSetup.status();
  const status = await machines.status();
  // While setting up, the pairing is one of its steps.
  return { ...status, ...(setup && { setup, pairing: undefined }) };
}

const threadRoots = (sessionId: string, provider: AgentProvider, projectId?: string, standaloneRoot?: string) => {
  const { worktrees, folders } = agents.workspace(sessionId);
  return agentRoots(provider, projectId, standaloneRoot, worktrees, folders);
};

const validateThread = (sessionId: string, roots: readonly string[], projectId?: string) => {
  const { worktrees, folders } = agents.workspace(sessionId);
  return validateAgentRoots(roots, projectId, worktrees, folders);
};

/** Readies a new or restored worktree as its project asks. Only for folders already trusted, as the script runs there. */
async function environmentOf(projectId: string | undefined, roots: readonly string[], signal: AbortSignal) {
  const environment = projectId && await projects.environment(projectId);
  if (!environment) return;
  return async (worktrees: readonly Worktree[]) =>
    prepareWorktrees(environment, roots, worktrees, { ...shellEnv(process.env, process.platform), PATH: await programPath() }, signal);
}

/** Where a thread's work is: its own checkout, or its first folder. */
async function movedFolder(sessionId: string) {
  const { projectId } = agents.movable(sessionId);
  const root = agents.workspace(sessionId).folders?.[0] ?? await projects.withSourceFolders(projectId, async ([folder]) => folder?.root);
  if (!root) throw new YokaiError('NOT_FOUND', 'This thread has no folder to move.');
  return worktreeRoots([root], agents.workspace(sessionId).worktrees)[0]!;
}

export const handlers = relayed(own, relay, fromDevice);
