import { useEffect } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Actions } from '@yokai/workbench-contract';
import { agentModelCacheMs } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';

type CatalogProvider = Actions['listAcpModels']['args']['provider'];

const agentKeys = {
  all: () => ['agents'] as const,
  snapshot: () => [...agentKeys.all(), 'snapshot'] as const,
  cursorModels: () => [...agentKeys.all(), 'cursor-models'] as const,
  acpModels: (provider: CatalogProvider, projectId?: string) => [...agentKeys.all(), 'acp-models', provider, projectId ?? null] as const,
};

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

export function useCursorModels(enabled: boolean) {
  return useQuery({
    queryKey: agentKeys.cursorModels(),
    queryFn: ({ signal }) => workbenchClient.agents.listCursorModels({ signal }),
    enabled,
    staleTime: agentModelCacheMs,
  });
}

export function useAcpModels(provider: CatalogProvider, enabled: boolean, projectId?: string) {
  return useQuery({
    queryKey: agentKeys.acpModels(provider, projectId),
    queryFn: ({ signal }) => workbenchClient.agents.listAcpModels(provider, projectId, { signal }),
    enabled,
    staleTime: agentModelCacheMs,
    retry: false,
  });
}

/** Keep streaming updates alive while users navigate outside Home. */
export function useAgentUpdates() {
  const cache = useQueryClient();
  useEffect(() => workbenchClient.agents.subscribe((snapshot) => {
    cache.setQueryData(agentOptions().queryKey, (previous) => revision(previous) >= snapshot.revision ? previous : snapshot);
  }), [cache]);
}
