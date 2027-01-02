import type { ModelInfo } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentModelsSchema, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModels } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { claudeOptions } from './claude-sdk';
import type { ClaudeSdk, LoadClaudeSdk } from './claude-sdk';

const name = agentProviderNames.claude;
const effortNames = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' } as const;
/** Leaves effort to the model. */
export const defaultEffort = 'default';

/** Claude Code's own row for the model it is configured for. */
const defaultModel = 'default';
/** What to ask Claude Code for. Nothing leaves the person's settings in charge. */
export const askedModel = (model?: string) => model === defaultModel ? undefined : model;

export interface ClaudeChoice {
  model?: string;
  effort?: string;
  planMode?: boolean;
}

/** Levels the person's or their organization's settings turn off. */
export interface ClaudePolicy {
  auto?: false;
  full?: false;
}

function efforts(model: ModelInfo | undefined) {
  const levels = model?.supportsEffort ? model.supportedEffortLevels ?? [] : [];
  return levels.length ? [{ id: defaultEffort, name: 'Default' }, ...levels.map((id) => ({ id, name: effortNames[id] ?? id }))] : undefined;
}

/** The models to choose from and the one used without a choice. Its own row is left out when the model is listed by name. */
function listed(models: ModelInfo[]) {
  const standard = models.find(({ value }) => value === defaultModel);
  const named = standard?.resolvedModel
    ? models.find((model) => model !== standard && model.resolvedModel === standard.resolvedModel) : undefined;
  return { models: named ? models.filter((model) => model !== standard) : models, current: (named ?? standard ?? models[0])?.value };
}

/** The model and effort choices for what is chosen, and the levels that ask instead. */
export function claudeSelection(reported: ModelInfo[], choice: ClaudeChoice, policy: ClaudePolicy): AgentModels {
  const { models, current: standard } = listed(reported);
  const options = models.map(({ value, displayName, resolvedModel }) => ({ id: value,
    name: (value === defaultModel && resolvedModel || displayName.trim() || value).slice(0, 120) }));
  const current = askedModel(choice.model) ?? standard;
  const model = models.find(({ value }) => value === current);
  const levels = efforts(model);
  const asksAt: AccessLevel[] = [
    ...(model?.supportsAutoMode && policy.auto !== false ? [] : ['auto' as const]),
    ...(policy.full === false ? ['full' as const] : []),
  ];
  const parsed = agentModelsSchema.safeParse({
    current, options,
    ...(levels && { effort: { current: choice.effort ?? defaultEffort, options: levels } }),
    planMode: Boolean(choice.planMode),
    ...(asksAt.length && { asksAt }),
  });
  if (!parsed.success) throw new YokaiError('INVALID_OUTPUT', `${name} did not report a usable model list.`);
  return parsed.data;
}

export function claudeModelEfforts(reported: ModelInfo[]) {
  return listed(reported).models.flatMap((model) => {
    const options = efforts(model);
    return options ? [{ modelId: model.value, options, recommended: defaultEffort }] : [];
  });
}

export async function claudePolicy(sdk: ClaudeSdk, workspace: string): Promise<ClaudePolicy> {
  try {
    const { effective } = await sdk.resolveSettings({ cwd: workspace, settingSources: ['user', 'project', 'local'] });
    return {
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
    const policy = await claudePolicy(sdk, workspace);
    const modelsWithoutAuto = listed(models).models.filter((model) => !model.supportsAutoMode || policy.auto === false).map(({ value }) => value);
    return { ...claudeSelection(models, { model: modelId }, policy), modelEfforts: claudeModelEfforts(models),
      ...(modelsWithoutAuto.length && { modelsWithoutAuto }) };
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    throw new YokaiError('INTERNAL', `Could not load ${name} models. Check the CLI sign-in and retry.`);
  } finally {
    release();
    query.close();
  }
}
