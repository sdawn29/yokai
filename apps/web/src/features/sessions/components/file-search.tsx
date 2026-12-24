import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { WorkspaceEntry, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, FileTypeIcon, SearchField, Notice, Loading } from '@yokai/ui';
import { onPhone, workbenchClient } from '../../../platform/client';
import { nameIn, splitName } from './workspace-names';

/** The box above the file tree. While it holds text, its matches stand in the tree's place. */
export function FileSearch({ scope, roots, query, onQueryChange, onOpen }: {
  scope: WorkspaceScope;
  roots: WorkspaceEntry[];
  query: string;
  onQueryChange(query: string): void;
  onOpen(path: string): void;
}) {
  const wanted = query.trim();
  const [asked, setAsked] = useState('');
  // Reading the folders for every keystroke would be wasted work.
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(wanted), 120);
    return () => window.clearTimeout(timer);
  }, [wanted]);
  const { data, error } = useQuery({
    queryKey: ['workspace-search', scope, asked],
    queryFn: ({ signal }) => workbenchClient.agents.searchWorkspaceFiles({ scope, query: asked }, { signal }),
    enabled: Boolean(wanted && asked), gcTime: 0, placeholderData: keepPreviousData, retry: false,
  });
  const current = wanted === asked;

  return <>
    <div className="phone-search shrink-0 px-1 pt-1">
      <SearchField page={onPhone()} label="Search files" value={query} maxLength={256} onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && query) {
            event.preventDefault();
            onQueryChange('');
          } else if (event.key === 'Enter' && current && data?.entries[0]) onOpen(data.entries[0].path);
        }} />
    </div>
    {wanted && <div className="dock-space min-h-0 flex-1 overflow-auto overscroll-contain p-1">
      {error ? <Notice form="line" className="px-2">{error.message}</Notice>
        : !data ? <Loading size="line" className="px-2">Searching</Loading>
          : !data.entries.length ? <p role="status" className="px-2 text-xs text-muted">No matching files.</p>
            : <ul aria-label="Matching files">{data.entries.map(({ path }) => {
              const name = nameIn(roots, path);
              const { folder, base } = splitName(name);
              return <li key={path}>
                <Button aria-label={name} onClick={() => onOpen(path)}
                  className="w-full min-w-0 justify-start gap-2 rounded-control px-2 text-start text-xs font-normal">
                  <FileTypeIcon path={path} />
                  <span className="min-w-0 shrink-0 truncate">{base}</span>
                  <span className="min-w-0 truncate text-subtle">{folder}</span>
                </Button>
              </li>;
            })}</ul>}
      {data?.limited && <p className="px-2 pt-1 text-xs text-muted">Only some matches are shown.</p>}
    </div>}
  </>;
}
