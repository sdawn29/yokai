import { queryOptions } from '@tanstack/react-query';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { requestKeys } from './request-keys';

export const requestOptions = (scope: WorkspaceScope) => queryOptions({
  queryKey: requestKeys.of(scope),
  queryFn: ({ signal }) => workbenchClient.pullRequests.read({ scope, signal }),
});

/** What a link in a thread leads to: nothing for another project's request, or when it cannot be read. */
export const linkOptions = (sessionId: string, url: string) => queryOptions({
  queryKey: requestKeys.link(sessionId, url),
  queryFn: ({ signal }) => workbenchClient.pullRequests.describe({ scope: { kind: 'thread', sessionId }, url }, { signal }),
  staleTime: 60_000,
  retry: false,
});
