import { agentProviderNames, nativeAgentProvider } from '@yokai/workbench-contract';
import type { AgentModel, AgentProvider, AgentSession, ExternalAgentProvider, NativeModels } from '@yokai/workbench-contract';
import type { PickerItem } from '@yokai/ui';
import { useAcpModels, useCursorModels } from './agent-queries';

interface ModelOption extends PickerItem {
  modelId?: string;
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

export function useModelChoices({ cursorAvailable, codexAvailable, claudeAvailable, nativeModels, projectId, enabled = true, session }: {
  cursorAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  nativeModels?: NativeModels;
  projectId?: string;
  enabled?: boolean;
  session?: AgentSession;
}) {
  const cursor = useCursorModels(enabled && cursorAvailable && (session?.provider !== 'cursor' || Boolean(session.newAgentSession)));
  const usesCatalog = (provider: ExternalAgentProvider) => enabled && (session?.provider !== provider || Boolean(session.newAgentSession));
  const codex = useAcpModels('codex', codexAvailable && usesCatalog('codex'), projectId);
  const claude = useAcpModels('claude', claudeAvailable && usesCatalog('claude'), projectId);

  function options(provider: ExternalAgentProvider, available: readonly AgentModel[]): ModelOption[] {
    const current = session?.provider === provider ? session : undefined;
    const remembered = current?.model;
    const catalog = current && !current.newAgentSession ? [] : available;
    const models = current?.models?.options ?? (remembered && !catalog.some(({ id }) => id === remembered.id)
      ? [...catalog, remembered] : catalog);
    const counts = new Map<string, number>();
    for (const { name } of models) counts.set(name, (counts.get(name) ?? 0) + 1);
    const namedModels = models.map(({ id, name }) => ({
      value: modelChoiceValue(provider, id), modelId: id, label: name,
      detail: (counts.get(name) ?? 0) > 1 ? id : undefined, keywords: [id],
    }));
    return current && !current.newAgentSession && namedModels.length
      ? namedModels : [{ value: provider, label: `${agentProviderNames[provider]} default` }, ...namedModels];
  }

  const groups: AgentChoices[] = [];
  if (cursorAvailable || session?.provider === 'cursor') groups.push({ provider: 'cursor', items: options('cursor', cursor.data ?? []) });
  if (codexAvailable || session?.provider === 'codex') groups.push({ provider: 'codex', items: options('codex', codex.data ?? []) });
  if (claudeAvailable || session?.provider === 'claude') groups.push({ provider: 'claude', items: options('claude', claude.data ?? []) });
  for (const provider of nativeAgentProvider.options) {
    const model = nativeModels?.[provider];
    if (model) groups.push({ provider, items: [{ value: provider, label: model.name }] });
  }
  groups.push({ provider: 'mock', items: [{ value: 'mock', label: 'Mock agent' }] });
  return { groups, catalogs: { Cursor: cursor, Codex: codex, [agentProviderNames.claude]: claude } };
}
