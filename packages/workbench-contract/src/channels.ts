import type { Actions } from './index';

/** Wire names shared by Electron main and the sandboxed preload. */
export const workbenchChannels = {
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
export const workbenchBridge = 'yokai';
