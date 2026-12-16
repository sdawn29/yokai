import { agentProviderNames, nativeAgentProvider } from '@yokai/workbench-contract';
import type { Actions, AgentModel, AgentModelConfiguration, AgentModels, AgentProvider, AgentSession, ExternalAgentProvider, NativeModels } from '@yokai/workbench-contract';
import type { PickerItem } from '@yokai/ui';
import { useAgentModels, useCachedModelCatalogs, useGrokModels } from './agent-queries';

interface ModelOption extends PickerItem {
  modelId?: string;
  configuration?: AgentModels;
  previewConfiguration?: AgentModelConfiguration;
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

export function useModelChoices({ grokAvailable, codexAvailable, claudeAvailable, nativeModels, projectId, enabled = true, session }: {
  grokAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  nativeModels?: NativeModels;
  projectId?: string;
  enabled?: boolean;
  session?: AgentSession;
}) {
  const usesCatalog = (provider: ExternalAgentProvider) => enabled && (session?.provider !== provider || Boolean(session.newAgentSession));
  const grokEnabled = grokAvailable && usesCatalog('grok');
  const codexEnabled = codexAvailable && usesCatalog('codex');
  const claudeEnabled = claudeAvailable && usesCatalog('claude');
  const cached = useCachedModelCatalogs(grokEnabled || codexEnabled || claudeEnabled, projectId).data;
  const grok = useGrokModels(grokEnabled);
  const codex = useAgentModels('codex', codexEnabled, projectId);
  const claude = useAgentModels('claude', claudeEnabled, projectId);
  const grokModels = grok.data ?? cached?.grok;
  const codexModels = codex.isError ? undefined : codex.data;
  const claudeModels = claude.data ?? cached?.claude;

  function options(provider: ExternalAgentProvider, available: readonly AgentModel[], catalogPreview?: Actions['listAgentModels']['result']): ModelOption[] {
    const current = session?.provider === provider ? session : undefined;
    const remembered = current?.model;
    const configuration = current?.models;
    const catalog = current && !current.newAgentSession ? [] : available;
    const models = current?.models?.options ?? (provider !== 'codex' && remembered && !catalog.some(({ id }) => id === remembered.id)
      ? [...catalog, remembered] : catalog);
    const modelEfforts = new Map(catalogPreview?.modelEfforts.map((entry) => [entry.modelId, entry]));
    function previewConfiguration(modelId = catalogPreview?.current): AgentModelConfiguration | undefined {
      if (!catalogPreview || !modelId) return undefined;
      const defaults = modelId === catalogPreview.current ? catalogPreview : undefined;
      const effort = defaults?.effort ?? modelEfforts.get(modelId);
      return { effort, contextLength: defaults?.contextLength };
    }
    const counts = new Map<string, number>();
    for (const { name } of models) counts.set(name, (counts.get(name) ?? 0) + 1);
    const namedModels = models.map(({ id, name }) => ({
      value: modelChoiceValue(provider, id), modelId: id, label: name,
      detail: (counts.get(name) ?? 0) > 1 ? id : undefined, keywords: [id],
      configuration: configuration?.current === id ? configuration : undefined,
      // Grok Build has no settings to preview before a session opens.
      preview: provider !== 'grok' && configuration?.current !== id,
      previewConfiguration: previewConfiguration(id),
      recommendedEffort: modelEfforts.get(id)?.recommended,
    }));
    if (provider === 'codex' && namedModels.length) {
      // Keep the default selection stable while the account catalog loads.
      return namedModels.map((item) => !configuration && !remembered && item.modelId === catalogPreview?.current
        ? { ...item, value: provider, modelId: undefined, keywords: [...item.keywords, 'default'] } : item);
    }
    return current && !current.newAgentSession && namedModels.length
      ? namedModels : [{ value: provider, label: `${agentProviderNames[provider]} default`, preview: provider !== 'grok', previewConfiguration: previewConfiguration() }, ...namedModels];
  }

  const groups: AgentChoices[] = [];
  if (grokAvailable) groups.push({ provider: 'grok', items: options('grok', grokModels ?? []) });
  if (codexAvailable) groups.push({ provider: 'codex', items: options('codex', codexModels?.options ?? [], codexModels) });
  if (claudeAvailable) groups.push({ provider: 'claude', items: options('claude', claudeModels?.options ?? [], claudeModels) });
  for (const provider of nativeAgentProvider.options) {
    const model = nativeModels?.[provider];
    if (model) groups.push({ provider, items: [{ value: provider, label: model.name }] });
  }
  groups.push({ provider: 'mock', items: [{ value: 'mock', label: 'Mock agent' }] });
  return { groups, permissionModes: { claude: claudeModels?.mode, codex: codexModels?.mode }, catalogs: {
    [agentProviderNames.grok]: { ...grok, data: grokModels },
    Codex: { ...codex, data: codexModels },
    [agentProviderNames.claude]: { ...claude, data: claudeModels },
  } };
}
