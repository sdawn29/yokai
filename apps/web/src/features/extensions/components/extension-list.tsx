import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { BlocksIcon, Button, EmptyState, FlatTabs, FolderIcon, IconButton, Notice, PageHeading, RetryIcon, SearchField, StatusLabel, Switch, TrashIcon } from '@yokai/ui';
import type { ExtensionLibrary, ExtensionSummary, ListedExtension } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import type { useExtensionActions } from '../data/extension-mutations';
import { contributionSummary, ExtensionCard } from './extension-card';

export const isEnabled = ({ status }: ExtensionSummary) => status === 'ready' || status === 'active' || status === 'activating';
const grid = 'grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))]';
const matches = (query: string, item: { name: string; id: string; description?: string }) =>
  [item.name, item.id, item.description].join(' ').toLowerCase().includes(query.trim().toLowerCase());

export function ExtensionList({ view, extensions, library, actions, refresh }: {
  view: 'installed' | 'available';
  extensions: readonly ExtensionSummary[];
  library?: ExtensionLibrary;
  actions: ReturnType<typeof useExtensionActions>;
  refresh(): void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const desktop = workbenchClient.mode === 'desktop';
  const installed = new Set(extensions.map(({ id }) => id));
  const folders = (library?.folders ?? []).map((folder) => ({ ...folder, available: folder.extensions.filter(({ id }) => !installed.has(id)) }));
  const availableCount = new Set(folders.flatMap(({ available }) => available.map(({ id }) => id))).size;
  const addExample = <Button variant="primary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>;
  const noMatch = <EmptyState title="No match" icon={<BlocksIcon size={16} />} description="Nothing matches your search."
    action={<Button variant="secondary" onClick={() => setQuery('')}>Clear search</Button>} />;

  function installedCards() {
    if (!extensions.length) return <EmptyState title="No extensions yet" icon={<BlocksIcon size={16} />}
      description={desktop ? 'Install one from a folder, or start with Hello Yokai.' : 'The desktop app includes Hello Yokai to help you get started.'}
      action={desktop && addExample} />;
    const shown = extensions.filter((item) => matches(query, item));
    if (!shown.length) return noMatch;
    return <nav aria-label="Extension pages"><ul role="list" className={grid}>
      {shown.map((item) => {
        const needsToken = library?.missingTokens.includes(item.id) && isEnabled(item);
        return <ExtensionCard key={item.id} icon={item.icon} version={item.version} description={item.description}
          title={<Link to={paths.extension} params={{ extensionId: item.id }} className="font-semibold text-ink no-underline after:absolute after:inset-0">{item.name}</Link>}
          control={<Switch aria-label={'Enable ' + item.name} checked={isEnabled(item)}
            readOnly={!desktop || actions.isPending || item.status === 'stopping'}
            onCheckedChange={(enabled) => actions.mutate({ kind: 'enable', id: item.id, enabled })} />}
          footer={item.status === 'failed' ? <StatusLabel tint indicator="failed">Failed</StatusLabel>
            : needsToken ? <>
              <StatusLabel tint indicator="attention">Token needed</StatusLabel>
              <Button variant="secondary" className="relative z-10"
                onClick={() => { void navigate({ to: paths.extension, params: { extensionId: item.id }, search: { tab: 'access' } }); }}>Set token</Button>
            </> : <span>{contributionSummary(item.adds)}</span>} />;
      })}
    </ul></nav>;
  }

  function availableCard(folder: string, item: ListedExtension) {
    return <ExtensionCard key={item.id} icon={item.icon} version={item.version} description={item.description}
      title={<span className="font-semibold">{item.name}</span>}
      footer={<>
        <span>{contributionSummary(item.adds)}</span>
        <Button variant="secondary" disabled={actions.isPending} aria-label={'Install ' + item.name}
          onClick={() => actions.mutate({ kind: 'install', folder, id: item.id })}>Install</Button>
      </>} />;
  }

  function availableFolders() {
    if (!folders.length) return <EmptyState title="No folders yet" icon={<FolderIcon size={16} />}
      description="Add a folder that holds your extensions, then install the ones you want." action={desktop && addExample} />;
    if (query && !folders.some(({ available }) => available.some((item) => matches(query, item)))) return noMatch;
    return folders.map((folder) => {
      const shown = folder.available.filter((item) => matches(query, item));
      return <section key={folder.path} className="grid min-w-0 gap-2" aria-label={folder.path}>
        <div className="flex items-center gap-2 text-subtle">
          <FolderIcon size={16} className="shrink-0" />
          <h2 className="min-w-0 flex-1 wrap-break-word"><code>{folder.path}</code></h2>
          <IconButton label="Scan again" onClick={refresh}><RetryIcon size={16} aria-hidden="true" /></IconButton>
          <IconButton label="Remove folder" danger disabled={actions.isPending}
            onClick={() => actions.mutate({ kind: 'remove-folder', folder: folder.path })}><TrashIcon size={16} aria-hidden="true" /></IconButton>
        </div>
        {shown.length > 0 ? <ul role="list" className={grid}>{shown.map((item) => availableCard(folder.path, item))}</ul>
          : !query && <p className="ui-list px-3 py-3 text-ui text-muted">
            {folder.extensions.length ? 'Everything here is installed.' : 'No extensions found here.'}
          </p>}
        {folder.unreadable > 0 && <Notice form="line" tone="caution">
          {folder.unreadable === 1 ? '1 folder here has a yokai.json that cannot be read' : `${folder.unreadable} folders here have a yokai.json that cannot be read`}
        </Notice>}
      </section>;
    });
  }

  return <>
    <PageHeading title="Extensions"
      description={desktop ? 'Commands, views and tools from the extensions you trust.' : 'Open Yokai desktop to add and manage local extensions.'}
      actions={desktop && <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-folder' })}>
        <FolderIcon size={16} aria-hidden="true" />Add folder
      </Button>} />
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FlatTabs label="Extension lists" value={view}
          tabs={[{ value: 'installed', label: 'Installed', suffix: String(extensions.length) }, { value: 'available', label: 'Available', suffix: String(availableCount) }]}
          onChange={(next) => { void navigate({ to: paths.extensions, search: next === 'available' ? { view: next } : {} }); }} />
        <SearchField page label="Search extensions" className="w-full sm:w-56" value={query} onValueChange={setQuery} />
      </div>
      {view === 'installed' ? installedCards() : availableFolders()}
    </div>
  </>;
}
