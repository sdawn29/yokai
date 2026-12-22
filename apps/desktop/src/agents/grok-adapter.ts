import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { grokAcp } from '../config/constants';
import { agentEnvironment } from './executable';
import { acpThread } from './acp-thread';
import { probeAcp } from './acp-probe';
import { grokPreview } from './grok-models';
import type { ToolRegistry } from './agent-tools';

/** `trust` tells Grok Build the folder is trusted, which it records and which lets its project settings load. */
export function launchGrok(executable: string, workspace: string, additionalRoots: readonly string[] = [], trust = false, review = false) {
  const home = process.env[grokAcp.homeEnv];
  const folders = additionalRoots.flatMap((folder) => ['--add-dir', folder]);
  return spawn(executable, [...grokAcp.globalArgs, ...(review ? grokAcp.reviewArgs : trust ? [grokAcp.trustFlag] : []), ...folders, ...grokAcp.agentArgs], {
    cwd: workspace,
    env: { ...agentEnvironment(), ...(home && { [grokAcp.homeEnv]: home }) },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

export function grokAgent(executable: string, workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry, initialSettings?: AgentModelSettings,
  trusted = false, review = false) {
  return acpThread({
    provider: 'grok', workspace, additionalDirectories: additionalRoots, initialModel, initialSettings, modelsChanged, tools, review,
    authMethods: grokAcp.authMethods,
    launch: () => launchGrok(executable, workspace, additionalRoots, trusted, review),
  });
}

/** Reads the account's models and their settings from the ACP handshake, without opening a session. */
export function previewGrok(executable: string, signal: AbortSignal, modelId?: string) {
  const name = agentProviderNames.grok;
  return probeAcp({
    name, signal,
    launch: () => launchGrok(executable, tmpdir()),
    read(_agent, initialized) {
      const advertised = initialized.authMethods ?? [];
      if (advertised.length && !advertised.some(({ id }) => grokAcp.authMethods.some((method) => method === id))) {
        throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI to load available models.`);
      }
      return grokPreview(initialized._meta?.modelState, modelId);
    },
  });
}
