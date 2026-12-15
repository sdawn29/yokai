import type { ModelInfo } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentModelsSchema, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { claudeOptions } from './claude-sdk';
import type { ClaudeSdk, LoadClaudeSdk } from './claude-sdk';

const name = agentProviderNames.claude;
const effortNames = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' } as const;
const modeNames: Record<string, string> = {
  default: 'Manual', acceptEdits: 'Accept edits', plan: 'Plan', auto: 'Auto', dontAsk: 'Don’t ask', bypassPermissions: 'Bypass permissions',
};
/** Leaves effort to the model. */
export const defaultEffort = 'default';

export interface ClaudeChoice {
  model?: string;
  effort?: string;
  mode?: string;
}

function efforts(model: ModelInfo | undefined) {
  const levels = model?.supportsEffort ? model.supportedEffortLevels ?? [] : [];
  return levels.length ? [{ id: defaultEffort, name: 'Default' }, ...levels.map((id) => ({ id, name: effortNames[id] ?? id }))] : undefined;
}

/** The model, effort and mode choices for what is chosen. `configured` is the mode the person's settings start in. */
export function claudeSelection(models: ModelInfo[], choice: ClaudeChoice, configured: string): AgentModels {
  const options = models.map(({ value, displayName }) => ({ id: value, name: displayName.trim().slice(0, 120) || value.slice(0, 120) }));
  const current = choice.model ?? options.find(({ id }) => id === 'default')?.id ?? options[0]?.id;
  const model = models.find(({ value }) => value === current);
  const levels = efforts(model);
  const mode = choice.mode ?? configured;
  // Bypass, and a mode Yokai does not offer, show only while they are in force.
  const offered = ['default', 'acceptEdits', 'plan', ...(model?.supportsAutoMode ? ['auto'] : [])];
  const modes = offered.includes(mode) ? offered : [...offered, mode];
  const parsed = agentModelsSchema.safeParse({
    current, options,
    ...(levels && { effort: { current: choice.effort ?? defaultEffort, options: levels } }),
    mode: { current: mode, options: modes.map((id) => ({ id, name: modeNames[id] ?? id })) },
  });
  if (!parsed.success) throw new YokaiError('INVALID_OUTPUT', `${name} did not report a usable model list.`);
  return parsed.data;
}

export function claudeModelEfforts(models: ModelInfo[]) {
  return models.flatMap((model) => {
    const options = efforts(model);
    return options ? [{ modelId: model.value, options }] : [];
  });
}

/** The permission mode the person's settings start a session in. */
export async function claudeDefaultMode(sdk: ClaudeSdk, workspace: string) {
  try {
    const { effective } = await sdk.resolveSettings({ cwd: workspace, settingSources: ['user', 'project', 'local'] });
    return effective.permissions?.defaultMode ?? 'default';
  } catch {
    // The session reports the mode in force once it starts.
    return 'default';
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
  signal.throwIfAborted();
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  const nothing = { [Symbol.asyncIterator]: () => ({ next: async () => { await released; return { done: true as const, value: undefined }; } }) };
  const query = sdk.query({
    prompt: nothing,
    options: { ...claudeOptions({ executable, workspace, additionalDirectories }), persistSession: false, tools: [] },
  });
  try {
    const { models } = await answered(query.initializationResult(), signal);
    if (modelId && !models.some(({ value }) => value === modelId)) {
      throw new YokaiError('INVALID_INPUT', 'This model is unavailable.');
    }
    return { ...claudeSelection(models, { model: modelId }, await claudeDefaultMode(sdk, workspace)), modelEfforts: claudeModelEfforts(models) };
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    throw new YokaiError('INTERNAL', `Could not load ${name} models. Check the CLI sign-in and retry.`);
  } finally {
    release();
    query.close();
  }
}
