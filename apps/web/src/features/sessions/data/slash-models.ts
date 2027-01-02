import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentModelSettings } from '@yokai/workbench-contract';
import type { AgentChoices } from './model-choices';

export interface SlashModel {
  value: string;
  label: string;
  provider: string;
  selected: boolean;
}

/** The models a thread can switch to in one step: each agent's list. */
export function slashModels(groups: readonly AgentChoices[], current: string): SlashModel[] {
  const all = groups.flatMap(({ provider, items }) => {
    const label = agentProviderNames[provider];
    return items.filter(({ hidden }) => !hidden).map((item) => ({ value: item.value, label: item.label, provider: label, selected: item.value === current }));
  });
  // The agent in use comes first, so the current model is in view.
  const using = groups.find(({ items }) => items.some(({ value }) => value === current))?.provider;
  const provider = using && agentProviderNames[using];
  return provider ? [...all.filter((model) => model.provider === provider), ...all.filter((model) => model.provider !== provider)] : all;
}

export interface SlashSetting {
  value: string;
  options: { id: string; name: string; recommended: boolean }[];
  /** The level in use, or the model's own default. */
  selected?: string;
}

/** The levels of a setting of the model in use, when its agent has already reported them. */
export function slashSetting(
  groups: readonly AgentChoices[], current: string, kind: 'effort' | 'contextLength', settings?: AgentModelSettings,
): SlashSetting | undefined {
  const item = groups.flatMap(({ items }) => items).find(({ value }) => value === current);
  const choices = (item?.configuration ?? item?.previewConfiguration)?.[kind];
  // One level alone is no choice, unless the agent has not said which it uses.
  if (!item || !choices || choices.options.length <= (choices.current ? 1 : 0)) return undefined;
  return {
    value: current, selected: settings?.[kind] ?? choices.current,
    options: choices.options.map(({ id, name }) => ({ id, name, recommended: kind === 'effort' && id === item.recommendedEffort })),
  };
}
