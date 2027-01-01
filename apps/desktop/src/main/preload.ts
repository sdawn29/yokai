import { contextBridge, ipcRenderer } from 'electron';
import { agentChanged, appUpdateChanged, appUpdateChannels, browserChannels, browserEvent, devServerChanged, fullscreenChanged, pullRequestsChanged, terminalOutput, workbenchBridge, workbenchChannels } from '@yokai/workbench-contract/channels';
import type { Actions, AgentUpdate, AppUpdate, AppUpdateActions, AppUpdateApi, BrowserActions, BrowserApi, BrowserEvent, DesktopApi, TerminalOutput } from '@yokai/workbench-contract';
import type { Result } from '@yokai/workbench-contract';

function call<K extends keyof Actions>(action: K, args: Actions[K]['args']): Promise<Result<Actions[K]['result']>> {
  return ipcRenderer.invoke(workbenchChannels[action], args) as Promise<Result<Actions[K]['result']>>;
}

function callPage<K extends keyof BrowserActions>(action: K, args: BrowserActions[K]['args']): Promise<Result<BrowserActions[K]['result']>> {
  return ipcRenderer.invoke(browserChannels[action], args) as Promise<Result<BrowserActions[K]['result']>>;
}

const browser: BrowserApi = {
  openPage: (args) => callPage('openPage', args),
  listPages: (args) => callPage('listPages', args),
  goToPage: (args) => callPage('goToPage', args),
  placePage: (args) => callPage('placePage', args),
  runPage: (args) => callPage('runPage', args),
  capturePage: (args) => callPage('capturePage', args),
  sizePage: (args) => callPage('sizePage', args),
  pickElement: (args) => callPage('pickElement', args),
  pageErrors: (args) => callPage('pageErrors', args),
  closePage: (args) => callPage('closePage', args),
  clearBrowsingData: () => callPage('clearBrowsingData', undefined),
  setPageShortcuts: (args) => callPage('setPageShortcuts', args),
  onEvent(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: BrowserEvent) => listener(value);
    ipcRenderer.on(browserEvent, receive);
    return () => ipcRenderer.removeListener(browserEvent, receive);
  },
};

function callUpdate<K extends keyof AppUpdateActions>(action: K): Promise<Result<AppUpdateActions[K]['result']>> {
  return ipcRenderer.invoke(appUpdateChannels[action], undefined) as Promise<Result<AppUpdateActions[K]['result']>>;
}

const appUpdates: AppUpdateApi = {
  getAppUpdate: () => callUpdate('getAppUpdate'),
  checkAppUpdate: () => callUpdate('checkAppUpdate'),
  startAppUpdate: () => callUpdate('startAppUpdate'),
  cancelAppUpdate: () => callUpdate('cancelAppUpdate'),
  restartToUpdate: () => callUpdate('restartToUpdate'),
  openReleasePage: () => callUpdate('openReleasePage'),
  onChange(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: AppUpdate) => listener(value);
    ipcRenderer.on(appUpdateChanged, receive);
    return () => ipcRenderer.removeListener(appUpdateChanged, receive);
  },
};

let fullscreen = false;
const fullscreenListeners = new Set<(value: boolean) => void>();
ipcRenderer.on(fullscreenChanged, (_event, value: unknown) => {
  if (typeof value !== 'boolean') return;
  fullscreen = value;
  for (const listener of fullscreenListeners) listener(fullscreen);
});

const api: DesktopApi = {
  nativeTrafficLights: process.platform === 'darwin',
  browser,
  appUpdates,
  onFullscreenChanged(listener) {
    fullscreenListeners.add(listener);
    listener(fullscreen);
    return () => { fullscreenListeners.delete(listener); };
  },
  getPreferences: () => call('getPreferences', undefined),
  setPreferences: (args) => call('setPreferences', args),
  resetPreferences: () => call('resetPreferences', undefined),
  listTrustedFolders: () => call('listTrustedFolders', undefined),
  revokeTrustedFolder: (args) => call('revokeTrustedFolder', args),
  getAppInfo: () => call('getAppInfo', undefined),
  showFolder: (args) => call('showFolder', args),
  exportThreads: () => call('exportThreads', undefined),
  deleteAllThreads: () => call('deleteAllThreads', undefined),
  copyDiagnostics: () => call('copyDiagnostics', undefined),
  testNotification: () => call('testNotification', undefined),
  getRemoteAccess: () => call('getRemoteAccess', undefined),
  setRemoteAccess: (args) => call('setRemoteAccess', args),
  startPairing: () => call('startPairing', undefined),
  cancelPairing: () => call('cancelPairing', undefined),
  removeDevice: (args) => call('removeDevice', args),
  listMachines: () => call('listMachines', undefined),
  pairMachine: (args) => call('pairMachine', args),
  cancelMachinePairing: () => call('cancelMachinePairing', undefined),
  setUpMachine: (args) => call('setUpMachine', args),
  cancelMachineSetup: () => call('cancelMachineSetup', undefined),
  removeMachine: (args) => call('removeMachine', args),
  listProjectRemotes: () => call('listProjectRemotes', undefined),
  cloneProject: (args) => call('cloneProject', args),
  machineProject: (args) => call('machineProject', args),
  cloneToMachine: (args) => call('cloneToMachine', args),
  previewThreadMove: (args) => call('previewThreadMove', args),
  exportThread: (args) => call('exportThread', args),
  importThread: (args) => call('importThread', args),
  settleMovedThread: (args) => call('settleMovedThread', args),
  moveThread: (args) => call('moveThread', args),
  openInEditor: (args) => call('openInEditor', args),
  listEditors: () => call('listEditors', undefined),
  updateAgentSession: (args) => call('updateAgentSession', args),
  queueAgentPrompt: (args) => call('queueAgentPrompt', args),
  getSettings: () => call('getSettings', undefined),
  pickAgentExecutable: (args) => call('pickAgentExecutable', args),
  resetAgentExecutable: (args) => call('resetAgentExecutable', args),
  setExternalProviderEnabled: (args) => call('setExternalProviderEnabled', args),
  saveLocalProvider: (args) => call('saveLocalProvider', args),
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
  agentSnapshot: () => call('agentSnapshot', undefined),
  deleteAgentSession: (args) => call('deleteAgentSession', args),
  copyReplyCode: (args) => call('copyReplyCode', args),
  openReplyLink: (args) => call('openReplyLink', args),
  readActivityFile: (args) => call('readActivityFile', args),
  readTurnDetails: (args) => call('readTurnDetails', args),
  readTurnImage: (args) => call('readTurnImage', args),
  readTurnVisual: (args) => call('readTurnVisual', args),
  readReplyImage: (args) => call('readReplyImage', args),
  fetchReplyImage: (args) => call('fetchReplyImage', args),
  setActivityDiffContext: (args) => call('setActivityDiffContext', args),
  setActivityDiffPosition: (args) => call('setActivityDiffPosition', args),
  setActivityDisclosure: (args) => call('setActivityDisclosure', args),
  listWorkspaceDirectory: (args) => call('listWorkspaceDirectory', args),
  readWorkspaceFile: (args) => call('readWorkspaceFile', args),
  readWorkspaceChanges: (args) => call('readWorkspaceChanges', args),
  readRepositories: (args) => call('readRepositories', args),
  readGitBranches: (args) => call('readGitBranches', args),
  readGitHistory: (args) => call('readGitHistory', args),
  readGitCommit: (args) => call('readGitCommit', args),
  readGitSetup: (args) => call('readGitSetup', args),
  readGitAccounts: (args) => call('readGitAccounts', args),
  fetchInBackground: (args) => call('fetchInBackground', args),
  runGitAction: (args) => call('runGitAction', args),
  readThreadWorktree: (args) => call('readThreadWorktree', args),
  removeWorktree: (args) => call('removeWorktree', args),
  restoreWorktree: (args) => call('restoreWorktree', args),
  writeCommitMessage: (args) => call('writeCommitMessage', args),
  searchWorkspaceFiles: (args) => call('searchWorkspaceFiles', args),
  setWorkspaceFilesState: (args) => call('setWorkspaceFilesState', args),
  searchConversations: (args) => call('searchConversations', args),
  cachedAgentModels: (args) => call('cachedAgentModels', args),
  listAgentCommands: (args) => call('listAgentCommands', args),
  listAgentModels: (args) => call('listAgentModels', args),
  previewAgentModel: (args) => call('previewAgentModel', args),
  listProjects: () => call('listProjects', undefined),
  pickProjectFolders: (args) => call('pickProjectFolders', args),
  addProject: (args) => call('addProject', args),
  updateProject: (args) => call('updateProject', args),
  removeProject: (args) => call('removeProject', args),
  listProjectSkills: (args) => call('listProjectSkills', args),
  readProjectSkill: (args) => call('readProjectSkill', args),
  createAgentSession: (args) => call('createAgentSession', args),
  forkAgentSession: (args) => call('forkAgentSession', args),
  resumeAgentSession: (args) => call('resumeAgentSession', args),
  sendAgentPrompt: (args) => call('sendAgentPrompt', args),
  setAgentAccess: (args) => call('setAgentAccess', args),
  setAgentModel: (args) => call('setAgentModel', args),
  switchAgent: (args) => call('switchAgent', args),
  previewUndo: (args) => call('previewUndo', args),
  undoTurns: (args) => call('undoTurns', args),
  redoTurns: (args) => call('redoTurns', args),
  stopAgentWork: (args) => call('stopAgentWork', args),
  steerAgentTurn: (args) => call('steerAgentTurn', args),
  stopAgentTurn: (args) => call('stopAgentTurn', args),
  answerAgentApproval: (args) => call('answerAgentApproval', args),
  answerAgentQuestion: (args) => call('answerAgentQuestion', args),
  mcp: (args) => call('mcp', args),
  readPullRequests: (args) => call('readPullRequests', args),
  runPullRequestAction: (args) => call('runPullRequestAction', args),
  readPullRequestLink: (args) => call('readPullRequestLink', args),
  showPullRequest: (args) => call('showPullRequest', args),
  onPullRequestsChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(pullRequestsChanged, receive);
    return () => ipcRenderer.removeListener(pullRequestsChanged, receive);
  },
  cancel: (args) => call('cancel', args),
  openTerminal: (args) => call('openTerminal', args),
  writeTerminal: (args) => call('writeTerminal', args),
  resizeTerminal: (args) => call('resizeTerminal', args),
  clearTerminal: (args) => call('clearTerminal', args),
  closeTerminal: (args) => call('closeTerminal', args),
  readOpenWork: (args) => call('readOpenWork', args),
  readFailedRequests: (args) => call('readFailedRequests', args),
  readDevServer: (args) => call('readDevServer', args),
  readDevServerOutput: (args) => call('readDevServerOutput', args),
  startDevServer: (args) => call('startDevServer', args),
  stopDevServer: (args) => call('stopDevServer', args),
  onDevServerChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(devServerChanged, receive);
    return () => ipcRenderer.removeListener(devServerChanged, receive);
  },
  onTerminalOutput(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: TerminalOutput) => listener(value);
    ipcRenderer.on(terminalOutput, receive);
    return () => ipcRenderer.removeListener(terminalOutput, receive);
  },
  onAgentChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: AgentUpdate) => listener(value);
    ipcRenderer.on(agentChanged, receive);
    return () => ipcRenderer.removeListener(agentChanged, receive);
  },
};

contextBridge.exposeInMainWorld(workbenchBridge, api);
