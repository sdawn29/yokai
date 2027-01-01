import { agentProviderNames, externalAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import { ChevronRightIcon, IconButton, PageHeading, Notice, EmptyState, SearchIcon } from '@yokai/ui';
import { useProjects } from '../../projects';
import { useSettingGroups } from '../data/use-setting-groups';
import { pages, pageSections } from '../model/pages';
import type { PageId } from '../model/pages';
import { SettingGroups, SettingRows, SettingSection, SettingSections } from './rows';
import type { SettingGroup } from './rows';

/** Matching settings from every page, editable where they are found. */
export function SettingsSearch({ query, onOpen }: { query: string; onOpen(page: PageId, projectId?: string): void }) {
  const { groups, error } = useSettingGroups('search');
  const projects = useProjects().data ?? [];
  const needle = query.toLowerCase();
  const matches = (...texts: unknown[]) => texts.some((text) => typeof text === 'string' && text.toLowerCase().includes(needle));
  const results = pageSections.flatMap(({ ids }) => ids).flatMap((page) => {
    const found = (groups[page] ?? []).flatMap((group): SettingGroup[] => {
      if (matches(pages[page].title, group.label) || ((group.body || group.section) && matches(group.words, group.note))) return [group];
      const rows = group.rows.filter((row) => matches(row.label, row.description, row.words));
      return rows.length ? [{ ...group, rows, body: undefined, section: undefined }] : [];
    });
    return found.length ? [{ page, groups: found }] : [];
  });
  // Pages that draw their own content are reached by the names on them.
  const elsewhere: { page: PageId; name: string; projectId?: string }[] = [
    ...[...externalAgentProvider.options, ...offeredNativeAgents].map((id) => ({ page: 'providers' as const, name: agentProviderNames[id] })),
    ...projects.map(({ id, name }) => ({ page: 'projects' as const, name, projectId: id })),
    { page: 'instructions' as const, name: 'Your instructions' },
    { page: 'git' as const, name: 'Git version and author' },
    { page: 'git' as const, name: 'GitHub and GitLab accounts' },
    { page: 'permissions' as const, name: 'Trusted folders' },
    { page: 'devices' as const, name: 'Remote access' },
    { page: 'threads' as const, name: 'Model and effort by agent' },
  ].filter(({ name }) => matches(name));

  return <>
    <PageHeading title={`Results for “${query}”`} id="settings-panel" />
    {error && <Notice>{error.message}</Notice>}
    {results.length === 0 && elsewhere.length === 0 && <EmptyState icon={<SearchIcon size={16} />} title="No setting matches" description="Try a shorter word." />}
    {results.map(({ page, groups: found }) => <div key={page} className="grid min-w-0 gap-3">
      <div className="setting-heading flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{pages[page].title}</h2>
        <IconButton label={`Open ${pages[page].title}`} onClick={() => onOpen(page)}><ChevronRightIcon size={16} /></IconButton>
      </div>
      <SettingSections><SettingGroups groups={found} prefix={'result-' + page} /></SettingSections>
    </div>)}
    {elsewhere.length > 0 && <SettingSection label="On other pages" id="result-elsewhere">
      <SettingRows rows={elsewhere.map(({ page, name, projectId }) => ({
        id: page + name, label: name, onOpen: () => onOpen(page, projectId),
        control: <><span className="text-xs text-subtle">{pages[page].title}</span><ChevronRightIcon size={12} className="shrink-0 text-subtle" /></>,
      }))} />
    </SettingSection>}
  </>;
}
