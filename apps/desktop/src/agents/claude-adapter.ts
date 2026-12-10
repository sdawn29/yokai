import { spawn } from 'node:child_process';
import { userInfo } from 'node:os';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { acpThread } from './acp-thread';
import type { ToolRegistry } from './agent-tools';
import { agentEnvironment } from './executable';

export function launchClaude(executable: string, workspace: string) {
  return spawn(executable, [], {
    cwd: workspace,
    // Claude Code uses the OS account name to find its saved macOS Keychain login.
    env: { ...agentEnvironment(), USER: userInfo().username, CLAUDE_AGENT_ACP_PROTOCOL: 'v1' },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

export function claudeAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry, initialSettings?: AgentModelSettings) {
  return acpThread({
    provider: 'claude', workspace, additionalDirectories, modelsChanged, initialModel, initialSettings, tools,
    launch: () => launchClaude(executable, workspace),
  });
}
