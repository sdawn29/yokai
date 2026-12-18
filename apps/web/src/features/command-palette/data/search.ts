import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';

export function usePaletteSearch(open: boolean, filter: string, query: string, scope?: WorkspaceScope) {
  const [asked, setAsked] = useState('');
  useEffect(() => {
    if (!open || !query) return setAsked('');
    const timer = window.setTimeout(() => setAsked(query), 120);
    return () => window.clearTimeout(timer);
  }, [query, open]);
  const search = open && workbenchClient.mode === 'desktop';
  const threads = search && (filter === 'Threads' || filter === 'All') && Boolean(query);
  const files = search && Boolean(scope) && (filter === 'Files' || (filter === 'All' && Boolean(query)));
  const ready = asked === query;
  const conversations = useQuery({
    queryKey: ['conversation-search', query], enabled: threads && ready, gcTime: 0, retry: false,
    queryFn: () => workbenchClient.agents.searchConversations(query),
  });
  const roots = useQuery({
    queryKey: ['mention-roots', scope], enabled: files, retry: false,
    queryFn: async ({ signal }) => (await workbenchClient.agents.listWorkspaceDirectory({ scope: scope! }, { signal })).entries,
  });
  const found = useQuery({
    queryKey: ['palette-files', scope, query], enabled: files && ready && Boolean(roots.data?.length),
    retry: false, gcTime: 0,
    queryFn: async ({ signal }) => {
      if (query) {
        const result = await workbenchClient.agents.searchWorkspaceFiles({ scope: scope!, query }, { signal });
        return { paths: result.entries.map(entry => entry.path), limited: result.limited };
      }
      const changes = await workbenchClient.agents.readWorkspaceChanges({ scope: scope! }, { signal });
      return { paths: changes.files.filter(file => file.status !== 'D').map(file => file.path).slice(0, 100), limited: false };
    },
  });
  const pending = (threads && (!ready || conversations.isFetching)) || (files && (!ready || roots.isFetching || found.isFetching));
  const message = [
    threads && conversations.isError && 'Saved messages are unavailable.',
    files && (roots.isError || found.isError) && (query ? 'File search is unavailable.' : 'Could not list changes. Type to search files.'),
    files && found.data?.limited && 'Only some files are shown. Refine your search.',
  ].filter(Boolean).join(' ');
  return {
    conversations: threads ? conversations.data ?? [] : [],
    paths: files ? found.data?.paths ?? [] : [],
    roots: roots.data ?? [], pending, message,
  };
}
