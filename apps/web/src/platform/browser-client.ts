import { defaultPreferences, YokaiError } from '@yokai/workbench-contract';
import type { WorkbenchClient } from './contracts';

async function desktopOnly(): Promise<never> {
  throw new YokaiError('FORBIDDEN', 'Open Yokai desktop to use this feature');
}

/** The web preview keeps preferences until the page is closed. */
let preferences = defaultPreferences;

export const browserClient: WorkbenchClient = {
  mode: 'preview',
  app: {
    preferences: async () => preferences,
    setPreferences: async (patch) => (preferences = { ...preferences, ...patch }),
    resetPreferences: async () => (preferences = defaultPreferences),
    trustedFolders: async () => [],
    revokeTrustedFolder: desktopOnly, info: desktopOnly, showFolder: desktopOnly, exportThreads: desktopOnly,
    deleteAllThreads: desktopOnly, copyDiagnostics: desktopOnly, testNotification: desktopOnly, openInEditor: desktopOnly, listEditors: desktopOnly,
  },
  remote: { status: desktopOnly, setEnabled: desktopOnly, startPairing: desktopOnly, cancelPairing: desktopOnly, removeDevice: desktopOnly,
      machines: desktopOnly, pairMachine: desktopOnly, cancelMachinePairing: desktopOnly,
      setUpMachine: desktopOnly, cancelMachineSetup: desktopOnly, removeMachine: desktopOnly,
      machineProject: desktopOnly, cloneToMachine: desktopOnly },
  settings: { get: desktopOnly, pickExecutable: desktopOnly, resetExecutable: desktopOnly,
    setExternalEnabled: desktopOnly, saveLocal: desktopOnly, getSetup: desktopOnly, installProvider: desktopOnly,
    signInProvider: desktopOnly, installModel: desktopOnly, updateProviders: desktopOnly, cancelSetup: desktopOnly,
    checkProviderUpdates: desktopOnly, getProviderUpdates: desktopOnly, copyInstallCommand: desktopOnly, openDownloadPage: desktopOnly },
  projects: { list: async () => [], pickFolders: desktopOnly, add: desktopOnly, update: desktopOnly, remove: desktopOnly, readOpenWork: desktopOnly, listSkills: desktopOnly, readSkill: desktopOnly },
  terminals: {
    open: desktopOnly,
    write: desktopOnly,
    resize: desktopOnly,
    clear: desktopOnly,
    close: desktopOnly,
    subscribe: () => () => {},
  },
  devServer: { read: desktopOnly, readOutput: desktopOnly, start: desktopOnly, stop: desktopOnly, subscribe: () => () => {} },
  agents: {
    getSnapshot: async () => ({ revision: 0, sessions: [], grokAvailable: false, codexAvailable: false, claudeAvailable: false, cursorAvailable: false }),
    searchConversations: desktopOnly,
    copyReplyCode: (code) => navigator.clipboard.writeText(code),
    openReplyLink: async (url) => { window.open(url, '_blank', 'noopener,noreferrer'); },
    readActivityFile: desktopOnly,
    readTurnDetails: desktopOnly,
    readTurnImage: desktopOnly,
    readTurnVisual: desktopOnly,
    readReplyImage: desktopOnly,
    fetchReplyImage: desktopOnly,
    setActivityDiffContext: desktopOnly,
    setActivityDiffPosition: desktopOnly,
    setActivityDisclosure: desktopOnly,
    listWorkspaceDirectory: desktopOnly,
    readWorkspaceFile: desktopOnly,
    readWorkspaceChanges: desktopOnly,
    readRepositories: desktopOnly,
    readBranches: desktopOnly,
    readHistory: desktopOnly,
    readCommit: desktopOnly,
    readGitSetup: desktopOnly,
    readGitAccounts: desktopOnly,
    fetchInBackground: desktopOnly,
    runGit: desktopOnly,
    readWorktree: desktopOnly,
    removeWorktree: desktopOnly,
    restoreWorktree: desktopOnly,
    writeCommitMessage: desktopOnly,
    searchWorkspaceFiles: desktopOnly,
    setWorkspaceFilesState: desktopOnly,
    cachedModels: desktopOnly,
    listCommands: desktopOnly,
    listAgentModels: desktopOnly,
    previewModel: desktopOnly,
    subscribe: () => () => {},
    create: desktopOnly, fork: desktopOnly, resume: desktopOnly, previewMove: desktopOnly, move: desktopOnly, send: desktopOnly, setAccess: desktopOnly, setModel: desktopOnly, switchAgent: desktopOnly, previewUndo: desktopOnly, undo: desktopOnly, redo: desktopOnly, stopWork: desktopOnly, steer: desktopOnly, stop: desktopOnly, answer: desktopOnly, answerQuestion: desktopOnly, delete: desktopOnly, update: desktopOnly, queue: desktopOnly,
  },
  mcp: desktopOnly,
  pullRequests: { read: desktopOnly, readFailed: desktopOnly, act: desktopOnly, describe: desktopOnly, show: desktopOnly, subscribe: () => () => {} },
};
