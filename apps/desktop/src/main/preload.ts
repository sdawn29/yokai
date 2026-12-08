import { contextBridge, ipcRenderer } from 'electron';
import { agentChanged, workbenchBridge, workbenchChanged, workbenchChannels } from '@yokai/workbench-contract/channels';
import type { Actions, AgentSnapshot, DesktopApi, Workbench } from '@yokai/workbench-contract';
import type { Result } from '@yokai/workbench-contract';

function call<K extends keyof Actions>(action: K, args: Actions[K]['args']): Promise<Result<Actions[K]['result']>> {
  return ipcRenderer.invoke(workbenchChannels[action], args) as Promise<Result<Actions[K]['result']>>;
}

const api: DesktopApi = {
  agentSnapshot: () => call('agentSnapshot', undefined),
  createAgentSession: (args) => call('createAgentSession', args),
  sendAgentPrompt: (args) => call('sendAgentPrompt', args),
  stopAgentTurn: (args) => call('stopAgentTurn', args),
  answerAgentApproval: (args) => call('answerAgentApproval', args),
  snapshot: () => call('snapshot', undefined),
  addFolder: () => call('addFolder', undefined),
  addExample: () => call('addExample', undefined),
  setEnabled: (args) => call('setEnabled', args),
  command: (args) => call('command', args),
  view: (args) => call('view', args),
  tool: (args) => call('tool', args),
  cancel: (args) => call('cancel', args),
  onChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: Workbench) => listener(value);
    ipcRenderer.on(workbenchChanged, receive);
    return () => ipcRenderer.removeListener(workbenchChanged, receive);
  },
  onAgentChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: AgentSnapshot) => listener(value);
    ipcRenderer.on(agentChanged, receive);
    return () => ipcRenderer.removeListener(agentChanged, receive);
  },
};

contextBridge.exposeInMainWorld(workbenchBridge, api);
