import { spawn } from 'node:child_process';
import { z } from 'zod';
import { actionSchemas, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { cursorAcp } from '../config/constants';
import { acpThread, modelConfiguration } from './acp-thread';
import { probeAcp } from './acp-probe';
import type { ToolRegistry } from './agent-tools';

/** `trust` tells Cursor the folder is trusted, which it records. Cursor opens no session in any other folder. */
export function launchCursor(env: Record<string, string>, executable: string, workspace: string, additionalRoots: readonly string[] = [], trust = false, review = false) {
  const config = process.env[cursorAcp.configEnv];
  const folders = additionalRoots.flatMap((folder) => [cursorAcp.additionalRootFlag, folder]);
  return spawn(executable, [...(trust ? [cursorAcp.trustFlag] : []), ...(review ? cursorAcp.reviewArgs : []), ...folders, ...cursorAcp.args], {
    cwd: workspace,
    env: { ...env, ...(config && { [cursorAcp.configEnv]: config }) },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

/** Yokai makes a thread only in folders the person trusted, or in an empty one of its own. */
export function cursorAgent(executable: string, workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry, initialSettings?: AgentModelSettings, review = false) {
  return acpThread({
    provider: 'cursor', workspace, additionalDirectories: additionalRoots, initialModel, initialSettings, modelsChanged, tools, review,
    launch: (env) => launchCursor(env, executable, workspace, additionalRoots, true, review),
  });
}

/** The reply to `cursor/list_available_models`: every model with its settings at their defaults. */
const availableModels = z.object({
  models: z.array(z.object({
    value: z.string(), name: z.string(),
    configOptions: z.array(z.object({
      id: z.string(), name: z.string(), category: z.string().optional(), type: z.literal('select'),
      currentValue: z.string(), options: z.array(z.object({ value: z.string(), name: z.string() })),
    })).optional(),
  })).min(1).max(1024),
});

/**
 * Reads Cursor's models without opening a session, which would be left in Cursor's history, and without
 * choosing one, which Cursor would keep as its own default. With `modelId`, the settings reported are that model's.
 */
export function previewCursor(executable: string, workspace: string, signal: AbortSignal, modelId?: string) {
  const name = agentProviderNames.cursor;
  return probeAcp({
    name, signal, capabilities: cursorAcp.clientCapabilities,
    launch: (env) => launchCursor(env, executable, workspace),
    async read(agent) {
      const unreadable = () => new YokaiError('INVALID_OUTPUT', `${name} returned no readable model list. Check the CLI sign-in and version.`);
      const listed = availableModels.safeParse(await agent.request('cursor/list_available_models', {}));
      if (!listed.success) throw unreadable();
      const { models } = listed.data;
      const choices = models.map(({ value, name }) => ({ value, name }));
      // Each model's settings are read the same way as a session's.
      const configurations = models.map((model) => modelConfiguration([
        { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model.value, options: choices },
        ...model.configOptions ?? [],
      ]));
      const chosen = models.findIndex(({ value }) => value === modelId);
      // Cursor does not say which model is its default, so no choice offers no settings.
      const current = models[Math.max(chosen, 0)]!.value;
      const catalog = actionSchemas.listAgentModels.result.safeParse({
        current,
        ...(chosen < 0 && { defaultUnknown: true }),
        options: models.map(({ value, name }) => ({ id: value, name })),
        effort: configurations[chosen]?.effort?.choices,
        contextLength: configurations[chosen]?.contextLength?.choices,
        // Cursor has no Auto level over ACP, and always has Plan and Q&A modes.
        asksAt: ['auto'],
        planMode: false,
        askMode: false,
        modelEfforts: models.flatMap(({ value }, index) => {
          const effort = configurations[index]?.effort?.choices;
          return effort ? [{ modelId: value, options: effort.options, recommended: effort.current }] : [];
        }),
        modelContexts: models.flatMap(({ value }, index) => {
          const context = configurations[index]?.contextLength?.choices;
          return context ? [{ modelId: value, ...context }] : [];
        }),
      });
      if (!catalog.success) throw unreadable();
      return catalog.data;
    },
  });
}
