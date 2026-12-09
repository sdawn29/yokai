import { spawn } from 'node:child_process';
import type { AgentModels } from '@yokai/workbench-contract';
import { codexAcp } from '../config/constants';
import { acpThread } from './acp-thread';
import type { ToolRegistry } from './agent-tools';
import { agentEnvironment } from './executable';

export function launchCodex(executable: string, workspace: string) {
  return spawn(executable, [], {
    cwd: workspace,
    env: { ...agentEnvironment(), INITIAL_AGENT_MODE: codexAcp.initialMode },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

export function codexAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry) {
  return acpThread({
    provider: 'codex', workspace, additionalDirectories, modelsChanged, initialModel, tools,
    launch: () => launchCodex(executable, workspace),
  });
}
