import axios from 'axios';
import { defaultPreferences, viewContent, workbenchSnapshotSchema, YokaiError } from '@yokai/workbench-contract';
import { previewHttp, sampleExtension } from '../config/constants';
import { webEnv } from '../config/env';
import type { RequestOptions, WorkbenchClient } from './contracts';

const http = axios.create({
  baseURL: webEnv.baseUrl,
  timeout: previewHttp.timeoutMs,
  headers: { Accept: 'application/json' },
});

async function getSnapshot({ signal }: RequestOptions = {}) {
  try {
    const { data } = await http.get<unknown>(previewHttp.snapshotPath, { signal });
    const parsed = workbenchSnapshotSchema.safeParse(data);
    if (!parsed.success) throw new YokaiError('INVALID_OUTPUT', 'Invalid browser preview fixture');
    return parsed.data;
  } catch (error) {
    if (axios.isCancel(error) || error instanceof YokaiError) throw error;
    throw new YokaiError('INTERNAL', 'Could not load browser preview data');
  }
}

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
  projects: { list: async () => [], pickFolders: desktopOnly, add: desktopOnly, update: desktopOnly, remove: desktopOnly, listSkills: desktopOnly, readSkill: desktopOnly },
  terminals: {
    open: desktopOnly,
    write: desktopOnly,
    resize: desktopOnly,
    close: desktopOnly,
    subscribe: () => () => {},
  },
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
    create: desktopOnly, fork: desktopOnly, resume: desktopOnly, previewMove: desktopOnly, move: desktopOnly, send: desktopOnly, setAccess: desktopOnly, setModel: desktopOnly, switchAgent: desktopOnly, stopWork: desktopOnly, steer: desktopOnly, stop: desktopOnly, answer: desktopOnly, answerQuestion: desktopOnly, delete: desktopOnly, update: desktopOnly, queue: desktopOnly,
  },
  workbench: { getSnapshot, subscribe: () => () => {} },
  extensions: { addFolder: desktopOnly, addExample: desktopOnly, library: async () => ({ folders: [], missingTokens: [] }), install: desktopOnly, removeFolder: desktopOnly, updateCredential: desktopOnly, setEnabled: desktopOnly, remove: desktopOnly },
  views: { get: async (id, { signal } = {}) => {
    if (id !== sampleExtension.viewId) throw new YokaiError('NOT_FOUND', 'Preview view unavailable');
    const { data } = await http.get<unknown>(previewHttp.viewPath, { signal });
    return { ...viewContent.parse(data), revision: 0 };
  }, act: desktopOnly, subscribe: () => () => {} },
  commands: { run: desktopOnly },
  tools: { run: desktopOnly },
};
