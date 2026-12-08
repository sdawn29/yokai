import { useEffect } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

const agentKeys = {
  all: () => ['agents'] as const,
  snapshot: () => [...agentKeys.all(), 'snapshot'] as const,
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

/** Keep streaming updates alive while users navigate outside Home. */
export function useAgentUpdates() {
  const cache = useQueryClient();
  useEffect(() => workbenchClient.agents.subscribe((snapshot) => {
    cache.setQueryData(agentOptions().queryKey, (previous) => revision(previous) >= snapshot.revision ? previous : snapshot);
  }), [cache]);
}
