import { z } from 'zod';
import { actionSchemas, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentModels } from '@yokai/workbench-contract';

const name = agentProviderNames.grok;
const effortNames: Record<string, string> = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high' };

/** The permission modes Yokai offers. Always-approve is left out, as Claude’s bypass mode is. */
export const grokModes = [{ id: 'default', name: 'Manual' }, { id: 'plan', name: 'Plan' }, { id: 'auto', name: 'Auto' }];
/** Slash commands that change permissions. The mode picker owns those. */
export const grokModeCommands = ['always-approve', 'auto-review', 'auto', 'yolo'];

/** Grok Build's extension to the initialize response. `grok models` prints IDs only, this has names and settings too. */
const modelState = z.object({
  currentModelId: z.string().optional(),
  availableModels: z.array(z.object({
    modelId: z.string().min(1).max(256),
    name: z.string().optional(),
    _meta: z.object({
      totalContextTokens: z.number().int().positive().optional().catch(undefined),
      reasoningEffort: z.string().optional().catch(undefined),
      reasoningEfforts: z.array(z.object({ value: z.string().min(1).max(256), label: z.string().optional() })).max(32).optional().catch(undefined),
    }).nullish(),
  })),
});

export function grokModelState(meta: unknown) {
  const state = modelState.safeParse(meta).data;
  const models = new Map<string, { name: string; contextTokens?: number; effort?: string; efforts?: { id: string; name: string }[] }>();
  for (const { modelId, name: label, _meta } of state?.availableModels ?? []) {
    if (models.has(modelId)) continue;
    const efforts = _meta?.reasoningEfforts?.map(({ value, label: effort }) =>
      ({ id: value, name: effortNames[value] ?? (effort?.trim().slice(0, 120) || value.slice(0, 120)) }));
    models.set(modelId, {
      name: label?.trim().slice(0, 120) || modelId.slice(0, 120),
      contextTokens: _meta?.totalContextTokens,
      effort: _meta?.reasoningEffort,
      efforts: efforts?.length ? efforts : undefined,
    });
  }
  return { current: state?.currentModelId, models };
}

/** What a draft can choose before a session exists. */
export function grokPreview(meta: unknown, modelId?: string): Actions['listAgentModels']['result'] {
  const { current: reported, models } = grokModelState(meta);
  const current = modelId ?? (reported && models.has(reported) ? reported : models.keys().next().value);
  const effortsFor = (id: string) => {
    const model = models.get(id);
    if (!model?.efforts) return;
    const recommended = model.efforts.some(({ id: level }) => level === model.effort) ? model.effort! : model.efforts[0]!.id;
    return { options: model.efforts, recommended };
  };
  const effort = current ? effortsFor(current) : undefined;
  const catalog = actionSchemas.listAgentModels.result.safeParse({
    current,
    options: [...models].map(([id, model]) => ({ id, name: model.name })),
    ...(effort && { effort: { current: effort.recommended, options: effort.options } }),
    mode: { current: 'default', options: grokModes },
    modelEfforts: [...models.keys()].flatMap((id) => {
      const levels = effortsFor(id);
      return levels ? [{ modelId: id, ...levels }] : [];
    }),
  });
  if (!catalog.success || !models.has(catalog.data.current)) {
    throw new YokaiError('INVALID_OUTPUT', `${name} returned no readable model list. Check the CLI sign-in and version.`);
  }
  return catalog.data;
}

export function grokSessionModels(models: AgentModels, mode: string): AgentModels {
  return { ...models, mode: { current: mode, options: grokModes } };
}
