import { z } from 'zod';
import type { ModelInfo, Query } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentModelsSchema, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModels } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { claudeOptions } from './claude-sdk';
import type { ClaudeSdk, LoadClaudeSdk } from './claude-sdk';

const name = agentProviderNames.claude;
const effortNames = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' } as const;
/** Threads and settings saved before effort was shown by its level can hold this. It is the same as no choice. */
export const askedEffort = (effort?: string) => effort === 'default' ? undefined : effort;

/** Claude Code's own row for the model it recommends, used when the settings name none. */
const defaultModel = 'default';
/** What to ask Claude Code for. Nothing leaves the person's settings in charge. */
export const askedModel = (model?: string) => model === defaultModel ? undefined : model;

export interface ClaudeChoice {
  model?: string;
  effort?: string;
  planMode?: boolean;
}

/** What the person's or their organization's settings decide. */
export interface ClaudePolicy {
  /** Levels they turn off. */
  auto?: false;
  full?: false;
  /** The model a thread starts on, as they write it. */
  model?: string;
  /** The effort used without a choice: by a model's full name, then for any other. */
  efforts?: Record<string, string>;
  effort?: string;
}

/** A model's levels and the one it runs at without a choice, when that is known. */
function efforts(model: ModelInfo | undefined, policy: ClaudePolicy) {
  const levels = model?.supportsEffort ? model.supportedEffortLevels ?? [] : [];
  if (!model || !levels.length) return undefined;
  const standard = policy.efforts?.[model.resolvedModel ?? model.value] ?? policy.effort;
  return { current: levels.find((id) => id === standard), options: levels.map((id) => ({ id, name: effortNames[id] ?? id })) };
}

/** The models to choose from and the one used without a choice. The default row is left out when that model is listed by name. */
function listed(reported: ModelInfo[], configured?: string) {
  const wanted = askedModel(configured);
  const own = (value?: string) => value ? reported.find((model) => model.value !== defaultModel && (model.value === value || model.resolvedModel === value)) : undefined;
  // A configured model that is not listed takes the default row, which asks for no model.
  const models = wanted && !own(wanted)
    ? reported.map((model) => model.value === defaultModel ? { ...model, resolvedModel: wanted } : model) : reported;
  const standard = models.find(({ value }) => value === defaultModel);
  const named = own(wanted ?? standard?.resolvedModel);
  return { models: named ? models.filter((model) => model !== standard) : models, current: (named ?? standard ?? models[0])?.value };
}

/** The model and effort choices for what is chosen, and the levels that ask instead. */
export function claudeSelection(reported: ModelInfo[], choice: ClaudeChoice, policy: ClaudePolicy): AgentModels {
  const { models, current: standard } = listed(reported, policy.model);
  const options = models.map(({ value, displayName, resolvedModel }) => ({ id: value,
    name: (value === defaultModel && resolvedModel || displayName.trim() || value).slice(0, 120) }));
  const current = askedModel(choice.model) ?? standard;
  const model = models.find(({ value }) => value === current);
  const levels = efforts(model, policy);
  const effort = askedEffort(choice.effort) ?? levels?.current;
  const asksAt: AccessLevel[] = [
    ...(model?.supportsAutoMode && policy.auto !== false ? [] : ['auto' as const]),
    ...(policy.full === false ? ['full' as const] : []),
  ];
  const parsed = agentModelsSchema.safeParse({
    current, options,
    ...(levels && { effort: { options: levels.options, ...(effort && { current: effort }) } }),
    planMode: Boolean(choice.planMode),
    ...(asksAt.length && { asksAt }),
  });
  if (!parsed.success) throw new YokaiError('INVALID_OUTPUT', `${name} did not report a usable model list.`);
  return parsed.data;
}

export function claudeModelEfforts(reported: ModelInfo[], policy: ClaudePolicy) {
  return listed(reported, policy.model).models.flatMap((model) => {
    const levels = efforts(model, policy);
    return levels ? [{ modelId: model.value, options: levels.options, ...(levels.current && { recommended: levels.current }) }] : [];
  });
}

export async function claudePolicy(sdk: ClaudeSdk, workspace: string): Promise<ClaudePolicy> {
  try {
    const { effective } = await sdk.resolveSettings({ cwd: workspace, settingSources: ['user', 'project', 'local'] });
    const perModel = Object.entries(effective.modelSettings ?? {}).flatMap(([model, { effortLevel }]) => effortLevel ? [[model, effortLevel]] : []);
    return {
      ...(effective.model && { model: effective.model }),
      ...(effective.effortLevel && { effort: effective.effortLevel }),
      ...(perModel.length && { efforts: Object.fromEntries(perModel) as Record<string, string> }),
      ...((effective.disableAutoMode ?? effective.permissions?.disableAutoMode) === 'disable' && { auto: false as const }),
      ...(effective.permissions?.disableBypassPermissionsMode === 'disable' && { full: false as const }),
    };
  } catch {
    // Unknown policy: neither Auto nor Full access goes past it.
    return { auto: false, full: false };
  }
}

/** Rejects when the CLI does not answer in time. */
export async function answered<T>(request: Promise<T>, signal?: AbortSignal) {
  let timer: NodeJS.Timeout | undefined;
  let abort: (() => void) | undefined;
  try {
    return await Promise.race([request, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new YokaiError('TIMEOUT', `${name} did not respond in time.`)), acpLimits.setupMs);
      abort = () => reject(new YokaiError('CANCELLED', `${name} session closed.`));
      signal?.addEventListener('abort', abort, { once: true });
    })]);
  } finally {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener('abort', abort);
  }
}

const appliedSettings = z.object({ applied: z.object({ model: z.string(), effort: z.string().nullish() }) });

/**
 * The policy with what the running session says it uses. `getSettings` is in the SDK but not in its types, so anything
 * else it does leaves the settings as they were read.
 */
export async function runningPolicy(query: Query, reported: ModelInfo[], choice: ClaudeChoice, policy: ClaudePolicy, signal?: AbortSignal): Promise<ClaudePolicy> {
  const { getSettings } = query as { getSettings?: () => Promise<unknown> };
  if (typeof getSettings !== 'function') return policy;
  try {
    const { applied: { model, effort } } = appliedSettings.parse(await answered(getSettings.call(query), signal));
    return {
      ...policy,
      ...(!askedModel(choice.model) && reported.some(({ resolvedModel }) => resolvedModel === model) && { model }),
      ...(!askedEffort(choice.effort) && effort && { efforts: { ...policy.efforts, [model]: effort } }),
    };
  } catch {
    return policy;
  }
}

/** Models for a thread that does not exist yet. The prompt never yields, so nothing is sent to the model. */
export async function claudeCatalog(load: LoadClaudeSdk, executable: string, workspace: string, additionalDirectories: string[],
  signal: AbortSignal, modelId?: string) {
  const sdk = await load();
  const options = await claudeOptions({ executable, workspace, additionalDirectories });
  signal.throwIfAborted();
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  const nothing = { [Symbol.asyncIterator]: () => ({ next: async () => { await released; return { done: true as const, value: undefined }; } }) };
  const query = sdk.query({
    prompt: nothing,
    options: { ...options, persistSession: false, tools: [] },
  });
  try {
    const { models } = await answered(query.initializationResult(), signal);
    if (modelId && !models.some(({ value }) => value === modelId)) {
      throw new YokaiError('INVALID_INPUT', 'This model is unavailable.');
    }
    const policy = await runningPolicy(query, models, {}, await claudePolicy(sdk, workspace), signal);
    const modelsWithoutAuto = listed(models, policy.model).models.filter((model) => !model.supportsAutoMode || policy.auto === false).map(({ value }) => value);
    return { ...claudeSelection(models, { model: modelId }, policy), modelEfforts: claudeModelEfforts(models, policy),
      ...(modelsWithoutAuto.length && { modelsWithoutAuto }) };
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    throw new YokaiError('INTERNAL', `Could not load ${name} models. Check the CLI sign-in and retry.`);
  } finally {
    release();
    query.close();
  }
}
