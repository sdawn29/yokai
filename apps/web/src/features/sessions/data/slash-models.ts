import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentModelSettings } from '@yokai/workbench-contract';
import { groupCursorVariants } from './cursor-model-variants';
import type { AgentChoices } from './model-choices';

export interface SlashModel {
  value: string;
  label: string;
  provider: string;
  selected: boolean;
}

/** The models a thread can switch to in one step: each agent's list, with a Cursor family standing for its default variant. */
export function slashModels(groups: readonly AgentChoices[], current: string): SlashModel[] {
  const all = groups.flatMap(({ provider, items }) => {
    const label = agentProviderNames[provider];
    if (provider !== 'cursor') return items.map((item) => ({ value: item.value, label: item.label, provider: label, selected: item.value === current }));
    const { displayed, families } = groupCursorVariants(items);
    return displayed.map((item) => {
      const variants = families.get(item.value)?.variants;
      const value = variants ? (variants.find((variant) => !variant.effort && !variant.context) ?? variants[0])!.value : item.value;
      const selected = variants ? variants.some((variant) => variant.value === current) : item.value === current;
      return { value, label: item.label, provider: label, selected };
    });
  });
  // The agent in use comes first, so the current model is in view.
  const index = all.findIndex(({ selected }) => selected);
  const provider = all[index]?.provider;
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
