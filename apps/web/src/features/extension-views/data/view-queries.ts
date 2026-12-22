import { queryOptions } from '@tanstack/react-query';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { viewKeys } from './view-keys';

export const viewOptions = (id: string, enabled: boolean, scope?: WorkspaceScope) => queryOptions({
  queryKey: [...viewKeys.detail(id), scope ?? null],
  queryFn: ({ signal }) => workbenchClient.views.get(id, { scope, signal }),
  enabled,
});
