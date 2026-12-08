import { queryOptions, useQuery } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';
import { workbenchKeys } from './workbench-keys';

function revision(value: unknown) {
  return value && typeof value === 'object' && 'revision' in value && typeof value.revision === 'number'
    ? value.revision
    : -1;
}

/** Keep the newest validated snapshot when a push races a query response. */
export const workbenchOptions = () => queryOptions({
  queryKey: workbenchKeys.snapshot(),
  queryFn: ({ signal }) => workbenchClient.workbench.getSnapshot({ signal }),
  structuralSharing: (previous, incoming) => revision(previous) > revision(incoming) ? previous : incoming,
  staleTime: Infinity,
});

export function useWorkbench() {
  return useQuery(workbenchOptions());
}
