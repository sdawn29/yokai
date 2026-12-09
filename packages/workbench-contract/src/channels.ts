import type { Actions } from './index';

/** Wire names shared by Electron main and the sandboxed preload. */
export const workbenchChannels = {
  agentSnapshot: 'yokai:agentSnapshot',
  listProjects: 'yokai:listProjects',
  pickProjectFolders: 'yokai:pickProjectFolders',
  addProject: 'yokai:addProject',
  removeProject: 'yokai:removeProject',
  createAgentSession: 'yokai:createAgentSession',
  sendAgentPrompt: 'yokai:sendAgentPrompt',
  stopAgentTurn: 'yokai:stopAgentTurn',
  answerAgentApproval: 'yokai:answerAgentApproval',
  snapshot: 'yokai:snapshot',
  addFolder: 'yokai:addFolder',
  addExample: 'yokai:addExample',
  setEnabled: 'yokai:setEnabled',
  command: 'yokai:command',
  view: 'yokai:view',
  tool: 'yokai:tool',
  cancel: 'yokai:cancel',
} as const satisfies Record<keyof Actions, string>;

export const workbenchChanged = 'yokai:changed';
export const fullscreenChanged = 'yokai:fullscreenChanged';
export const agentChanged = 'yokai:agentChanged';
export const workbenchBridge = 'yokai';
