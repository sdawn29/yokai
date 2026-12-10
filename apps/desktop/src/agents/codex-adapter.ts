import { spawn } from 'node:child_process';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { codexAcp } from '../config/constants';
import { acpThread } from './acp-thread';
import type { ToolRegistry } from './agent-tools';
import { agentEnvironment } from './executable';

export function launchCodex(executable: string, workspace: string, previewModel?: string) {
  return spawn(executable, [], {
    cwd: workspace,
    env: {
      ...agentEnvironment(), INITIAL_AGENT_MODE: codexAcp.initialMode,
      ...(previewModel && { CODEX_CONFIG: JSON.stringify({ model: previewModel }) }),
    },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

export function codexAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry, initialSettings?: AgentModelSettings) {
  return acpThread({
    provider: 'codex', workspace, additionalDirectories, modelsChanged, initialModel, initialSettings, tools,
    launch: () => launchCodex(executable, workspace),
  });
}
