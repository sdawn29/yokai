import { agentProviderNames, modelSettingsFromCatalog, nativeAgentProvider } from '@yokai/workbench-contract';
import type { Actions, AgentModel, AgentModelConfiguration, AgentModels, AgentProvider, AgentSessionView, ExternalAgentProvider, NativeModels } from '@yokai/workbench-contract';
import type { PickerItem } from '@yokai/ui';
import { useAgentModels, useCachedModelCatalogs } from './agent-queries';

interface ModelOption extends PickerItem {
  modelId?: string;
  configuration?: AgentModels;
  previewConfiguration?: AgentModelConfiguration;
  /** No loaded list has this model, so its settings must be asked for. */
  preview?: boolean;
  recommendedEffort?: string;
}

export interface AgentChoices {
  provider: AgentProvider;
  items: readonly ModelOption[];
}

export function modelChoiceValue(provider: AgentProvider, modelId?: string) {
  return modelId === undefined ? provider : `${provider}:${modelId}`;
}

export function findModelChoice(groups: readonly AgentChoices[], value: string) {
  for (const { provider, items } of groups) {
    const option = items.find((item) => item.value === value);
    if (option) return { provider, ...(option.modelId ? { modelId: option.modelId } : {}) };
  }
  return undefined;
}

export function useModelChoices({ grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, projectId, machineId, enabled = true, session }: {
  grokAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  cursorAvailable: boolean;
  nativeModels?: NativeModels;
  projectId?: string;
  /** A paired Mac whose agents these are. */
  machineId?: string;
  enabled?: boolean;
  session?: AgentSessionView;
}) {
  const usesCatalog = (provider: ExternalAgentProvider) => enabled && (session?.provider !== provider || Boolean(session.newAgentSession));
  const grokEnabled = grokAvailable && usesCatalog('grok');
  const codexEnabled = codexAvailable && usesCatalog('codex');
  const claudeEnabled = claudeAvailable && usesCatalog('claude');
  const cursorEnabled = cursorAvailable && usesCatalog('cursor');
  const cached = useCachedModelCatalogs(!machineId && (grokEnabled || codexEnabled || claudeEnabled || cursorEnabled), projectId).data;
  const grok = useAgentModels('grok', grokEnabled, projectId, machineId);
  const codex = useAgentModels('codex', codexEnabled, projectId, machineId);
  const claude = useAgentModels('claude', claudeEnabled, projectId, machineId);
  const cursor = useAgentModels('cursor', cursorEnabled, projectId, machineId);
  // This Mac's saved lists say nothing about another's.
  const saved = machineId ? undefined : cached;
  const grokModels = grok.data ?? saved?.grok;
  const codexModels = codex.isError ? undefined : codex.data;
  const claudeModels = claude.data ?? saved?.claude;
  const cursorModels = cursor.data ?? saved?.cursor;

  function options(provider: ExternalAgentProvider, available: readonly AgentModel[], catalogPreview?: Actions['listAgentModels']['result']): ModelOption[] {
    const current = session?.provider === provider ? session : undefined;
    const remembered = current?.model;
    const configuration = current?.models;
    const catalog = current && !current.newAgentSession ? [] : available;
    const models = current?.models?.options ?? (provider !== 'codex' && remembered && !catalog.some(({ id }) => id === remembered.id)
      ? [...catalog, remembered] : catalog);
    const modelEfforts = new Map(catalogPreview?.modelEfforts.map((entry) => [entry.modelId, entry]));
    const listed = new Set(catalogPreview?.options.map(({ id }) => id));
    const previewConfiguration = (modelId?: string) => (catalogPreview && modelSettingsFromCatalog(catalogPreview, modelId)) ?? undefined;
    const counts = new Map<string, number>();
    for (const { name } of models) counts.set(name, (counts.get(name) ?? 0) + 1);
    const namedModels = models.map(({ id, name }) => ({
      value: modelChoiceValue(provider, id), modelId: id, label: name,
      detail: (counts.get(name) ?? 0) > 1 ? id : undefined, keywords: [id],
      configuration: configuration?.current === id ? configuration : undefined,
      preview: configuration?.current !== id && !listed.has(id),
      previewConfiguration: previewConfiguration(id),
      recommendedEffort: modelEfforts.get(id)?.recommended,
    }));
    // What the agent uses without a choice. Its value is the same while the list loads, when it is the only row.
    const unchosen = { value: provider, label: agentProviderNames[provider] };
    if (!namedModels.length) return [{ ...unchosen, previewConfiguration: previewConfiguration() }];
    if (configuration || remembered) return namedModels;
    // An agent that does not say which model that is goes by its own name until it does.
    if (catalogPreview?.defaultUnknown) return [{ ...unchosen, hidden: true }, ...namedModels];
    return namedModels.map((item) => item.modelId === catalogPreview?.current
      ? { ...item, value: provider, modelId: undefined, keywords: [...item.keywords, 'default'] } : item);
  }

  const groups: AgentChoices[] = [];
  if (grokAvailable) groups.push({ provider: 'grok', items: options('grok', grokModels?.options ?? [], grokModels) });
  if (codexAvailable) groups.push({ provider: 'codex', items: options('codex', codexModels?.options ?? [], codexModels) });
  if (claudeAvailable) groups.push({ provider: 'claude', items: options('claude', claudeModels?.options ?? [], claudeModels) });
  if (cursorAvailable) groups.push({ provider: 'cursor', items: options('cursor', cursorModels?.options ?? [], cursorModels) });
  for (const provider of nativeAgentProvider.options) {
    const model = nativeModels?.[provider];
    if (model) groups.push({ provider, items: [{ value: provider, label: model.name }] });
  }
  if (!machineId) groups.push({ provider: 'mock', items: [{ value: 'mock', label: 'Mock agent' }] });
  return { groups, agentCatalogs: { grok: grokModels, claude: claudeModels, codex: codexModels, cursor: cursorModels }, catalogs: {
    [agentProviderNames.grok]: { ...grok, data: grokModels },
    Codex: { ...codex, data: codexModels },
    [agentProviderNames.claude]: { ...claude, data: claudeModels },
    [agentProviderNames.cursor]: { ...cursor, data: cursorModels },
  } };
}
