import type { Actions } from './index';

/** Wire names shared by Electron main and the sandboxed preload. */
export const workbenchChannels = {
  getSettings: 'yokai:getSettings',
  pickAgentExecutable: 'yokai:pickAgentExecutable',
  resetAgentExecutable: 'yokai:resetAgentExecutable',
  setExternalProviderEnabled: 'yokai:setExternalProviderEnabled',
  saveLocalProvider: 'yokai:saveLocalProvider',
  agentSnapshot: 'yokai:agentSnapshot',
  copyReplyCode: 'yokai:copyReplyCode',
  openReplyLink: 'yokai:openReplyLink',
  readActivityFile: 'yokai:readActivityFile',
  setActivityDiffContext: 'yokai:setActivityDiffContext',
  setActivityDiffPosition: 'yokai:setActivityDiffPosition',
  setActivityDisclosure: 'yokai:setActivityDisclosure',
  listWorkspaceDirectory: 'yokai:listWorkspaceDirectory',
  readWorkspaceFile: 'yokai:readWorkspaceFile',
  setWorkspaceFilesState: 'yokai:setWorkspaceFilesState',
  searchConversations: 'yokai:searchConversations',
  listCursorModels: 'yokai:listCursorModels',
  cachedAgentModels: 'yokai:cachedAgentModels',
  listAcpModels: 'yokai:listAcpModels',
  previewAgentModel: 'yokai:previewAgentModel',
  listProjects: 'yokai:listProjects',
  pickProjectFolders: 'yokai:pickProjectFolders',
  addProject: 'yokai:addProject',
  removeProject: 'yokai:removeProject',
  listProjectSkills: 'yokai:listProjectSkills',
  readProjectSkill: 'yokai:readProjectSkill',
  createAgentSession: 'yokai:createAgentSession',
  resumeAgentSession: 'yokai:resumeAgentSession',
  sendAgentPrompt: 'yokai:sendAgentPrompt',
  setAgentModel: 'yokai:setAgentModel',
  switchAgent: 'yokai:switchAgent',
  stopAgentTurn: 'yokai:stopAgentTurn',
  answerAgentApproval: 'yokai:answerAgentApproval',
  snapshot: 'yokai:snapshot',
  addFolder: 'yokai:addFolder',
  addExample: 'yokai:addExample',
  setEnabled: 'yokai:setEnabled',
  updateExtensionCredential: 'yokai:updateExtensionCredential',
  command: 'yokai:command',
  view: 'yokai:view',
  tool: 'yokai:tool',
  cancel: 'yokai:cancel',
} as const satisfies Record<keyof Actions, string>;

export const workbenchChanged = 'yokai:changed';
export const fullscreenChanged = 'yokai:fullscreenChanged';
export const agentChanged = 'yokai:agentChanged';
export const workbenchBridge = 'yokai';
