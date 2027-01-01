import { actionSchemas, agentUpdateSchema, problemSchema, terminalOutputSchema, YokaiError } from '@yokai/workbench-contract';
import type { Actions, DesktopApi } from '@yokai/workbench-contract';
import { z } from 'zod';
import type { RequestOptions, WorkbenchClient } from './contracts';

const envelope = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), value: z.unknown() }),
  z.strictObject({ ok: z.literal(false), error: problemSchema }),
]);

export function createDesktopClient(api: DesktopApi): WorkbenchClient {
  async function call<K extends keyof Actions>(action: K, args: Actions[K]['args']): Promise<Actions[K]['result']> {
    const invoke = api[action] as (payload: Actions[K]['args']) => Promise<unknown>;
    const reply = envelope.safeParse(await invoke(args));
    if (!reply.success) throw new YokaiError('PROTOCOL', 'Invalid desktop response');
    if (!reply.data.ok) throw new YokaiError(reply.data.error.code, reply.data.error.message);
    const resultSchema = actionSchemas[action].result;
    const result = resultSchema.safeParse(reply.data.value);
    if (!result.success) throw new YokaiError('PROTOCOL', 'Invalid desktop result');
    return result.data;
  }

  async function run<T>(invoke: (requestId: string) => Promise<T>, { signal }: RequestOptions = {}) {
    signal?.throwIfAborted();
    const requestId = crypto.randomUUID();
    const cancel = () => { void call('cancel', { requestId }).catch(() => {}); };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      return await invoke(requestId);
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }

  return {
    mode: 'desktop',
    app: {
      preferences: () => call('getPreferences', undefined),
      setPreferences: (patch) => call('setPreferences', patch),
      resetPreferences: () => call('resetPreferences', undefined),
      trustedFolders: () => call('listTrustedFolders', undefined),
      revokeTrustedFolder: (folder) => call('revokeTrustedFolder', { folder }),
      info: () => call('getAppInfo', undefined),
      showFolder: (target) => call('showFolder', { target }),
      exportThreads: () => call('exportThreads', undefined),
      deleteAllThreads: () => call('deleteAllThreads', undefined),
      copyDiagnostics: () => call('copyDiagnostics', undefined),
      testNotification: () => call('testNotification', undefined),
      openInEditor: (args) => call('openInEditor', args),
      listEditors: () => call('listEditors', undefined),
    },
    remote: {
      status: () => call('getRemoteAccess', undefined),
      setEnabled: (enabled) => call('setRemoteAccess', { enabled }),
      startPairing: () => call('startPairing', undefined),
      cancelPairing: () => call('cancelPairing', undefined),
      removeDevice: (id) => call('removeDevice', { id }),
      machines: () => call('listMachines', undefined),
      pairMachine: (args) => call('pairMachine', args),
      cancelMachinePairing: () => call('cancelMachinePairing', undefined),
      setUpMachine: (args) => call('setUpMachine', args),
      cancelMachineSetup: () => call('cancelMachineSetup', undefined),
      removeMachine: (id) => call('removeMachine', { id }),
      machineProject: (args) => call('machineProject', args),
      cloneToMachine: (args) => call('cloneToMachine', args),
    },
    settings: {
      get: () => call('getSettings', undefined),
      pickExecutable: (args) => call('pickAgentExecutable', args),
      resetExecutable: (args) => call('resetAgentExecutable', args),
      setExternalEnabled: (args) => call('setExternalProviderEnabled', args),
      saveLocal: (args) => call('saveLocalProvider', args),
      getSetup: () => call('getSetup', undefined),
      installProvider: (args) => call('installProvider', args),
      signInProvider: (args) => call('signInProvider', args),
      installModel: () => call('installModel', undefined),
      updateProviders: (args) => call('updateProviders', args),
      cancelSetup: () => call('cancelSetup', undefined),
      checkProviderUpdates: () => call('checkProviderUpdates', undefined),
      getProviderUpdates: () => call('getProviderUpdates', undefined),
      copyInstallCommand: (args) => call('copyInstallCommand', args),
      openDownloadPage: (args) => call('openDownloadPage', args),
    },
    projects: {
      list: () => call('listProjects', undefined),
      pickFolders: (args) => call('pickProjectFolders', args),
      add: (args) => call('addProject', args),
      update: (args) => call('updateProject', args),
      remove: (id) => call('removeProject', { id }),
      readOpenWork: (projectId, options) => run((requestId) => call('readOpenWork', { projectId, requestId }), options),
      listSkills: (projectId, options) => run((requestId) => call('listProjectSkills', { projectId, requestId }), options),
      readSkill: (args, options) => run((requestId) => call('readProjectSkill', { ...args, requestId }), options),
    },
    terminals: {
      open: (args) => call('openTerminal', args),
      write: (args) => call('writeTerminal', args),
      resize: (args) => call('resizeTerminal', args),
      clear: (args) => call('clearTerminal', args),
      close: (args) => call('closeTerminal', args),
      subscribe: (listener) => api.onTerminalOutput((value) => {
        const parsed = terminalOutputSchema.safeParse(value);
        if (parsed.success) listener(parsed.data);
      }),
    },
    devServer: {
      read: (sessionId) => call('readDevServer', { sessionId }),
      readOutput: (sessionId) => call('readDevServerOutput', { sessionId }),
      start: (sessionId) => call('startDevServer', { sessionId }),
      stop: (sessionId) => call('stopDevServer', { sessionId }),
      subscribe: (listener) => api.onDevServerChanged(listener),
    },
    agents: {
      getSnapshot: () => call('agentSnapshot', undefined),
      copyReplyCode: (code) => call('copyReplyCode', { code }),
      openReplyLink: (url) => call('openReplyLink', { url }),
      readActivityFile: (args, options) => run((requestId) => call('readActivityFile', { ...args, requestId }), options),
      readTurnDetails: (args, options) => run((requestId) => call('readTurnDetails', { ...args, requestId }), options),
      readReplyImage: (args, options) => run((requestId) => call('readReplyImage', { ...args, requestId }), options),
      fetchReplyImage: (args, options) => run((requestId) => call('fetchReplyImage', { ...args, requestId }), options),
      readTurnVisual: (args, options) => run((requestId) => call('readTurnVisual', { ...args, requestId }), options),
      readTurnImage: (args, options) => run((requestId) => call('readTurnImage', { ...args, requestId }), options),
      setActivityDiffContext: (args) => call('setActivityDiffContext', args),
      setActivityDiffPosition: (args) => call('setActivityDiffPosition', args),
      setActivityDisclosure: (args) => call('setActivityDisclosure', args),
      listWorkspaceDirectory: (args, options) => run((requestId) => call('listWorkspaceDirectory', { ...args, requestId }), options),
      readWorkspaceFile: (args, options) => run((requestId) => call('readWorkspaceFile', { ...args, requestId }), options),
      readWorkspaceChanges: (args, options) => run((requestId) => call('readWorkspaceChanges', { ...args, requestId }), options),
      readRepositories: (args, options) => run((requestId) => call('readRepositories', { ...args, requestId }), options),
      readBranches: (args, options) => run((requestId) => call('readGitBranches', { ...args, requestId }), options),
      readHistory: (args, options) => run((requestId) => call('readGitHistory', { ...args, requestId }), options),
      readCommit: (args, options) => run((requestId) => call('readGitCommit', { ...args, requestId }), options),
      readGitSetup: (options) => run((requestId) => call('readGitSetup', { requestId }), options),
      readGitAccounts: (options) => run((requestId) => call('readGitAccounts', { requestId }), options),
      fetchInBackground: (sessionId, options) => run((requestId) => call('fetchInBackground', { sessionId, requestId }), options),
      runGit: (args, options) => run((requestId) => call('runGitAction', { ...args, requestId }), options),
      readWorktree: (sessionId, options) => run((requestId) => call('readThreadWorktree', { sessionId, requestId }), options),
      removeWorktree: (sessionId, options) => run((requestId) => call('removeWorktree', { sessionId, requestId }), options),
      restoreWorktree: (sessionId, options) => run((requestId) => call('restoreWorktree', { sessionId, requestId }), options),
      writeCommitMessage: (args, options) => run((requestId) => call('writeCommitMessage', { ...args, requestId }), options),
      searchWorkspaceFiles: (args, options) => run((requestId) => call('searchWorkspaceFiles', { ...args, requestId }), options),
      setWorkspaceFilesState: (args) => call('setWorkspaceFilesState', args),
      searchConversations: (query) => call('searchConversations', { query }),
      cachedModels: (projectId) => call('cachedAgentModels', projectId ? { projectId } : {}),
      listCommands: (args, options) => run((requestId) => call('listAgentCommands', { ...args, requestId }), options),
      listAgentModels: (provider, projectId, options, machineId) => run(
        (requestId) => call('listAgentModels', { requestId, provider, ...(projectId ? { projectId } : {}), ...(machineId && { machineId }) }), options,
      ),
      previewModel: (args, options) => run((requestId) => call('previewAgentModel', { ...args, requestId }), options),
      subscribe: (listener) => api.onAgentChanged((value) => {
        const parsed = agentUpdateSchema.safeParse(value);
        if (parsed.success) listener(parsed.data);
      }),
      create: (args, options) => args.worktree ? run((requestId) => call('createAgentSession', { ...args, requestId }), options) : call('createAgentSession', args),
      fork: (args, options) => run((requestId) => call('forkAgentSession', { ...args, requestId }), options),
      resume: (args) => call('resumeAgentSession', args),
      send: (args, options) => args.includeConversation ? run((requestId) => call('sendAgentPrompt', { ...args, requestId }), options) : call('sendAgentPrompt', args),
      setAccess: (args) => call('setAgentAccess', args),
      setModel: (args) => call('setAgentModel', args),
      switchAgent: (args) => call('switchAgent', args),
      previewUndo: (args, options) => run((requestId) => call('previewUndo', { ...args, requestId }), options),
      undo: (args, options) => run((requestId) => call('undoTurns', { ...args, requestId }), options),
      redo: (sessionId, options) => run((requestId) => call('redoTurns', { sessionId, requestId }), options),
      stopWork: (args) => call('stopAgentWork', args),
      steer: (args) => call('steerAgentTurn', args),
      stop: (args) => call('stopAgentTurn', args),
      answer: (args) => call('answerAgentApproval', args),
      answerQuestion: (args) => call('answerAgentQuestion', args),
      previewMove: (sessionId) => call('previewThreadMove', { sessionId }),
      move: (args) => call('moveThread', args),
      delete: (args) => call('deleteAgentSession', args),
      update: (args) => call('updateAgentSession', args),
      queue: (args) => call('queueAgentPrompt', args),
    },
    mcp: (args) => call('mcp', args),
    pullRequests: {
      read: (options) => run((requestId) => call('readPullRequests', { requestId, ...(options?.scope && { scope: options.scope }) }), options),
      act: (request, options) => run((requestId) => call('runPullRequestAction', { requestId, ...(options?.scope && { scope: options.scope }), request }), options),
      describe: (args, options) => run((requestId) => call('readPullRequestLink', { ...args, requestId }), options),
      show: (args) => run((requestId) => call('showPullRequest', { ...args, requestId })),
      readFailed: (projectId, options) => run((requestId) => call('readFailedRequests', { projectId, requestId }), options),
      subscribe: (listener) => api.onPullRequestsChanged(listener),
    },
  };
}
