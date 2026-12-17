import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { SlashMenuFiles } from '@yokai/ui';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { nameIn, splitName } from '../components/workspace-names';

/** The files `@` offers: the changed ones until something is typed, then the ones that match. */
export function useFileMentions(scope: WorkspaceScope | undefined): SlashMenuFiles | undefined {
  const [query, onQuery] = useState<string>();
  const wanted = query?.trim().slice(0, 256);
  const enabled = Boolean(scope) && wanted !== undefined && workbenchClient.mode === 'desktop';
  const roots = useQuery({
    queryKey: ['mention-roots', scope], enabled, retry: false,
    queryFn: async ({ signal }) => (await workbenchClient.agents.listWorkspaceDirectory({ scope: scope! }, { signal })).entries,
  });
  const found = useQuery({
    queryKey: ['mention-files', scope, wanted], enabled, gcTime: 0, placeholderData: keepPreviousData, retry: false,
    queryFn: async ({ signal }) => wanted
      ? (await workbenchClient.agents.searchWorkspaceFiles({ scope: scope!, query: wanted }, { signal })).entries.map(({ path }) => path)
      : (await workbenchClient.agents.readWorkspaceChanges({ scope: scope! }, { signal })).files
        .filter(({ status }) => status !== 'D').map(({ path }) => path),
  });
  if (!scope) return undefined;
  const folders = roots.data;
  return {
    onQuery,
    status: roots.error || found.error ? 'Could not search the files.' : found.isFetching || roots.isFetching ? 'Searching' : wanted ? 'No matching files' : 'Type to search files',
    entries: !enabled || !folders ? [] : (found.data ?? []).slice(0, 50).map((path) => {
      const shown = nameIn(folders, path);
      const { base, folder } = splitName(shown);
      // With one folder, the path within it is enough to say which file. With several, it is not.
      return { path: folders.length === 1 ? shown : path, name: base, folder };
    }),
  };
}
