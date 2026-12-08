import { queryOptions } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';
import { viewKeys } from './view-keys';

export const viewOptions = (id: string, enabled: boolean) => queryOptions({
  queryKey: viewKeys.detail(id),
  queryFn: ({ signal }) => workbenchClient.views.get(id, { signal }),
  enabled,
});
