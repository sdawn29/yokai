import { agentProviderNames, externalAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import { Button, PageGroup, PageHeading, Notice, EmptyState, SearchIcon } from '@yokai/ui';
import { useProjects } from '../../projects';
import { actionList } from '../../shortcuts/actions';
import { useSettingGroups } from '../data/use-setting-groups';
import { pages, pageSections } from '../model/pages';
import type { PageId } from '../model/pages';
import { SettingRows } from './rows';

/** Matching settings from every page, editable where they are found. */
export function SettingsSearch({ query, onOpen }: { query: string; onOpen(page: PageId, projectId?: string): void }) {
  const { groups, message, error } = useSettingGroups('search');
  const projects = useProjects().data ?? [];
  const needle = query.toLowerCase();
  const matches = (...texts: unknown[]) => texts.some((text) => typeof text === 'string' && text.toLowerCase().includes(needle));
  const results = pageSections.flatMap(({ ids }) => ids).flatMap((page) => (groups[page] ?? []).map((group) => ({
    page, label: group.label,
    rows: group.rows.filter((row) => matches(row.label, row.description, group.label, pages[page].title)),
  }))).filter(({ rows }) => rows.length > 0);
  // Pages that draw their own content are reached by the names on them.
  const elsewhere: { page: PageId; name: string; projectId?: string }[] = [
    ...[...externalAgentProvider.options, ...offeredNativeAgents].map((id) => ({ page: 'providers' as const, name: agentProviderNames[id] })),
    ...actionList.map(({ label }) => ({ page: 'shortcuts' as const, name: label })),
    ...projects.map(({ id, name }) => ({ page: 'projects' as const, name, projectId: id })),
    { page: 'instructions' as const, name: 'Your instructions' },
    { page: 'instructions' as const, name: 'Commit message prompt' },
    { page: 'permissions' as const, name: 'Trusted folders' },
    { page: 'devices' as const, name: 'Remote access' },
    { page: 'defaults' as const, name: 'Model and effort by agent' },
  ].filter(({ name }) => matches(name));

  return <>
    <PageHeading title={`Results for “${query}”`} id="settings-panel" />
    {error && <Notice>{error.message}</Notice>}
    <p role="status" className="sr-only">{message}</p>
    {results.length === 0 && elsewhere.length === 0 && <EmptyState icon={<SearchIcon size={16} />} title="No setting matches" description="Try a shorter word." />}
    {results.map(({ page, label, rows }) => <PageGroup key={page + label} id={'result-' + page + label.replace(/\W+/g, '-')}
      label={`${pages[page].title} · ${label}`} action={<Button className="text-xs text-muted" onClick={() => onOpen(page)}>Open page</Button>}>
      <SettingRows rows={rows} />
    </PageGroup>)}
    {elsewhere.length > 0 && <PageGroup label="On other pages" id="result-elsewhere">
      <SettingRows rows={elsewhere.map(({ page, name, projectId }) => ({
        id: page + name, label: name,
        control: <Button className="text-xs text-muted" aria-label={`Open ${name} on ${pages[page].title}`} onClick={() => onOpen(page, projectId)}>{pages[page].title}</Button>,
      }))} />
    </PageGroup>}
  </>;
}
