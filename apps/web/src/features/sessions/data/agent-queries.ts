import { useEffect } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { applyAgentUpdate } from '@yokai/workbench-contract';
import type { Actions, ExternalAgentProvider } from '@yokai/workbench-contract';
import { agentModelCacheMs } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';

type CatalogProvider = Actions['listAgentModels']['args']['provider'];

const agentKeys = {
  all: () => ['agents'] as const,
  snapshot: () => [...agentKeys.all(), 'snapshot'] as const,
  cachedCatalogs: () => [...agentKeys.all(), 'cached-models'] as const,
  settingsProvider: (provider?: ExternalAgentProvider) => [...agentKeys.all(), 'model-settings', provider ?? null] as const,
  commandsProvider: (provider: ExternalAgentProvider) => [...agentKeys.all(), 'commands', provider] as const,
  catalogProvider: (provider: CatalogProvider) => [...agentKeys.all(), 'agent-models', provider] as const,
  agentModels: (provider: CatalogProvider, projectId?: string, machineId?: string) => [...agentKeys.catalogProvider(provider), projectId ?? null, machineId ?? null] as const,
};

export function resetProviderModels(cache: QueryClient, provider: ExternalAgentProvider) {
  return Promise.all([
    cache.resetQueries({ queryKey: agentKeys.cachedCatalogs() }),
    cache.resetQueries({ queryKey: agentKeys.catalogProvider(provider) }),
    cache.resetQueries({ queryKey: agentKeys.settingsProvider(provider) }),
    cache.resetQueries({ queryKey: agentKeys.commandsProvider(provider) }),
  ]);
}

function revision(value: unknown) {
  return value && typeof value === 'object' && 'revision' in value && typeof value.revision === 'number'
    ? value.revision : -1;
}

const agentOptions = () => queryOptions({
  queryKey: agentKeys.snapshot(),
  queryFn: () => workbenchClient.agents.getSnapshot(),
  staleTime: Infinity,
  structuralSharing: (previous, incoming) => revision(previous) > revision(incoming) ? previous : incoming,
});

export function useAgentSnapshot() {
  return useQuery(agentOptions());
}

export function useCachedModelCatalogs(enabled: boolean, projectId?: string) {
  return useQuery({
    queryKey: [...agentKeys.cachedCatalogs(), projectId ?? null],
    queryFn: () => workbenchClient.agents.cachedModels(projectId),
    enabled,
    staleTime: agentModelCacheMs,
  });
}

export function useAgentModels(provider: CatalogProvider, enabled: boolean, projectId?: string, machineId?: string) {
  return useQuery({
    queryKey: agentKeys.agentModels(provider, projectId, machineId),
    // Not cancelled on leaving the page: a slow list has to finish once to be there the next time.
    queryFn: () => workbenchClient.agents.listAgentModels(provider, projectId, undefined, machineId),
    enabled,
    staleTime: provider === 'codex' ? 0 : agentModelCacheMs,
    retry: false,
  });
}

/** What an agent offers before a thread of its own has said. */
export function useAgentCommands(provider: ExternalAgentProvider | undefined, projectId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...agentKeys.commandsProvider(provider ?? 'grok'), projectId ?? null],
    queryFn: ({ signal }) => workbenchClient.agents.listCommands({ provider: provider!, ...(projectId ? { projectId } : {}) }, { signal }),
    enabled: enabled && Boolean(provider),
    staleTime: agentModelCacheMs,
    retry: false,
  });
}

type ModelSettingsRequest = Omit<Actions['previewAgentModel']['args'], 'requestId'>;

export function useModelSettings(request?: ModelSettingsRequest, enabled = Boolean(request)) {
  return useQuery({
    queryKey: [...agentKeys.settingsProvider(request?.provider), request?.scope ?? null, request?.modelId ?? null],
    queryFn: ({ signal }) => workbenchClient.agents.previewModel(request!, { signal }),
    enabled,
    staleTime: agentModelCacheMs,
    retry: false,
  });
}

/** Keep streaming updates alive while users navigate outside Home. */
export function useAgentUpdates() {
  const cache = useQueryClient();
  useEffect(() => workbenchClient.agents.subscribe((update) => {
    const { queryKey } = agentOptions();
    const previous = cache.getQueryData(queryKey);
    if (revision(previous) >= update.revision) return;
    const next = previous && applyAgentUpdate(previous, update);
    if (next) cache.setQueryData(queryKey, next);
    // An update was missed, so read everything once. A read already under way is left to finish.
    else void cache.refetchQueries({ queryKey, exact: true }, { cancelRefetch: false });
  }), [cache]);
}
