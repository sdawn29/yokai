import { queryOptions } from '@tanstack/react-query';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { requestKeys } from './request-keys';

export const requestOptions = (scope: WorkspaceScope) => queryOptions({
  queryKey: requestKeys.of(scope),
  queryFn: ({ signal }) => workbenchClient.pullRequests.read({ scope, signal }),
});
