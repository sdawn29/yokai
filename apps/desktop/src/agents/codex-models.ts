import { z } from 'zod';
import { actionSchemas, agentModelsSchema, YokaiError } from '@yokai/workbench-contract';
import type { AgentModelSettings, AgentModels } from '@yokai/workbench-contract';
import { codexRpc } from './codex-rpc';
import type { CodexRpc } from './codex-rpc';

const id = z.string().min(1).max(256);
const model = z.object({
  model: id, displayName: z.string(), hidden: z.boolean(), isDefault: z.boolean(),
  supportedReasoningEfforts: z.array(z.object({ reasoningEffort: id })), defaultReasoningEffort: id,
  inputModalities: z.array(z.string()),
});
const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1, 120);

export async function codexModels(rpc: CodexRpc, cwd: string) {
  const models = (await rpc.list('model/list', {}, model)).filter((item) => !item.hidden);
  const profiles = await rpc.list('permissionProfile/list', { cwd }, z.object({ id, allowed: z.boolean() }));
  const options = models.map(({ model: id, displayName }) => ({ id, name: displayName.trim().slice(0, 120) || title(id) }));
  const recommended = models.find((item) => item.isDefault) ?? models[0];
  if (!recommended) throw new YokaiError('NOT_FOUND', 'No Codex models available. Check codex login.');
  const defaultModel = recommended.model;
  const modes = [{ id: 'read-only', name: 'Read only' }, { id: 'workspace-write', name: 'Workspace write' },
    ...profiles.filter(({ allowed, id }) => allowed && !id.startsWith(':') && id.length <= 237)
      .map(({ id }) => ({ id: 'permission-profile:' + id, name: title(id) }))];
  const modelEfforts = models.flatMap((item) => item.supportedReasoningEfforts.length ? [{
    modelId: item.model, recommended: item.defaultReasoningEffort,
    options: item.supportedReasoningEfforts.map(({ reasoningEffort: id }) => ({ id, name: title(id) })),
  }] : []);

  function select(current = defaultModel, settings: AgentModelSettings = {}): AgentModels {
    const effort = modelEfforts.find(({ modelId }) => modelId === current);
    const mode = settings.mode ?? 'read-only';
    if (!options.some(({ id }) => id === current) || !modes.some(({ id }) => id === mode) ||
      settings.contextLength || settings.effort && !effort?.options.some(({ id }) => id === settings.effort)) {
      throw new YokaiError('INVALID_INPUT', 'Choose a supported Codex model, effort and permission mode.');
    }
    return agentModelsSchema.parse({ current, options, mode: { options: modes, current: mode },
      effort: effort && { options: effort.options, current: settings.effort ?? effort.recommended } });
  }
  return { select, modelEfforts, images: (id: string) => models.some((m) => m.model === id && m.inputModalities.includes('image')) };
}

export async function previewCodex(executable: string, cwd: string, signal: AbortSignal, modelId?: string) {
  const rpc = codexRpc(executable, cwd, signal);
  try {
    await rpc.initialize();
    const catalog = await codexModels(rpc, cwd);
    return actionSchemas.listAgentModels.result.parse({ ...catalog.select(modelId), modelEfforts: catalog.modelEfforts });
  } finally { rpc.close(); }
}
