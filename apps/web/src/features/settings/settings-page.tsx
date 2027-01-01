import { useEffect, useRef, useState } from 'react';
import { Link, useLinkProps, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import {
  ArrowUpIcon, Button, ArrowRightIcon, ChevronRightIcon, EmptyState, IconButton, XIcon, PageHeading, SearchField, TerminalIcon, Tooltip, Notice,
  Loading, PlainButton,
  RetryIcon, UndoIcon,
} from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { SidebarAction, SidebarGroupHeading } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { useLayout } from '../../app/layout-state';
import { onPhone, usePhone, workbenchClient } from '../../platform/client';
import { useProjects } from '../projects';
import { useShortcuts } from '../shortcuts/store';
import { SampleConversation, useSessionPreview } from '../sessions';
import { Devices } from './components/devices';
import { InstructionsField } from './components/instructions-field';
import { ModelDefaults } from './components/model-defaults';
import { NewProject, ProjectSettings } from './components/project-settings';
import { McpTools, ToolScope } from './components/mcp-tools';
import { ProvidersView } from './components/providers-view';
import { SettingCard, SettingGroups, SettingSection, SettingSections } from './components/rows';
import { SettingsSearch } from './components/settings-search';
import { TrustedFolders } from './components/trusted-folders';
import { useWaitingUpdates } from './components/provider-updates';
import { useUpdatesDialog } from './data/updates-dialog';
import { useChangeProviderSettings, useProviderSettings } from './data/settings-queries';
import { useSettingGroups } from './data/use-setting-groups';
import { pages, pageSections } from './model/pages';
import type { PageId, SettingsPanel } from './model/pages';

export { settingsPanel } from './model/pages';
export type { SettingsPanel } from './model/pages';
type Provider = ExternalAgentProvider | NativeAgentProvider;

export function SettingsPage({ panel, provider }: { panel: SettingsPanel; provider?: Provider }) {
  const selected: Provider | undefined = panel === 'external' ? externalAgentProvider.safeParse(provider).data ?? 'grok'
    : panel === 'local' ? nativeAgentProvider.safeParse(provider).data ?? 'ollama'
    : undefined;
  const page: PageId = panel === 'external' || panel === 'local' ? 'providers' : panel;
  const [query, setQuery] = useState('');
  const [projectId, setProjectId] = useState<string>();
  const navigate = useNavigate();
  const needle = query.trim();
  const project = useProjects().data?.find(({ id }) => page === 'projects' && id === projectId);
  // A phone shows what matches in the list itself, so its page stays as it was.
  const results = needle && !onPhone() ? needle : '';
  const title = results ? 'Search' : pages[page].title;

  const phone = usePhone();
  const setLeftOpen = useLayout((state) => state.setLeftOpen);

  function open(next: PageId, project?: string) {
    // The page may already be the one behind the list, so its address would not change.
    if (phone) setLeftOpen(false);
    setQuery('');
    setProjectId(project);
    void navigate({ to: paths.settings, search: { panel: next } });
  }

  return <WorkspaceFrame section="Settings" title={project && !results ? project.name : title} parent={project && !results
    ? ['Settings', { label: 'Projects', onSelect: () => setProjectId(undefined) }] : 'Settings'} heading={false}
    sidebar={<SettingsNavigation page={results ? undefined : page} selected={selected} query={query} onQuery={setQuery} onOpen={open} />}>
    <section className="page-content @container" aria-labelledby="settings-panel">
      {results ? <SettingsSearch query={results} onOpen={open} />
        : page === 'providers' ? <ProviderPanel title={title} selected={selected} />
        : <Page key={page} page={page} projectId={projectId} project={project?.name} onProject={setProjectId} />}
    </section>
  </WorkspaceFrame>;
}

function Page({ page, projectId, project, onProject }: { page: PageId; projectId?: string; project?: string; onProject(id?: string): void }) {
  const { groups, error } = useSettingGroups(page);
  const { overrides, resetAll } = useShortcuts();
  const shown = groups[page] ?? [];
  const actions = page === 'shortcuts' ? <Button variant="secondary" disabled={Object.keys(overrides).length === 0} onClick={resetAll}><UndoIcon size={16} />Reset all</Button>
    : page === 'tools' ? <ToolScope />
    : page === 'projects' && !project && workbenchClient.mode === 'desktop' ? <NewProject onCreated={onProject} /> : undefined;

  return <>
    <PageHeading title={project ?? pages[page].title} id="settings-panel" actions={actions}
      description={project ? 'Overrides apply to threads in this project.' : pages[page].description} />
    {error && <Notice>{error.message}</Notice>}
    <SettingSections>
      {(page === 'appearance' || page === 'conversation') && <SettingSection label="Preview" id="settings-preview" hideLabel><SettingCard><SampleConversation /></SettingCard></SettingSection>}
      {page === 'tools' && <McpTools />}
      {page === 'instructions' && <InstructionsField />}
      {page === 'devices' && <Devices />}
      {page === 'projects' && <ProjectSettings openId={projectId} onOpen={onProject} />}
      <SettingGroups groups={page === 'threads' ? shown.slice(0, 1) : shown} />
      {page === 'threads' && <><ModelDefaults /><SettingGroups groups={shown.slice(1)} /></>}
      {page === 'permissions' && <TrustedFolders />}
    </SettingSections>
  </>;
}

/** Search, then every page in its group. A provider's own page keeps Providers marked. */
function SettingsNavigation({ page, selected, query, onQuery, onOpen }: {
  page?: PageId; selected?: Provider; query: string; onQuery(query: string): void; onOpen(page: PageId, projectId?: string): void;
}) {
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      // Typed as text in a field, and a dialog keeps the keys pressed over it.
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      search.current?.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const navigate = useNavigate();
  const lastHome = useSessionPreview((state) => state.lastHome);
  const updates = useWaitingUpdates();
  const review = useUpdatesDialog((state) => state.review);
  const updatesLabel = updates.length === 1 ? '1 provider update' : `${updates.length} provider updates`;

  const updatesButton = updates.length > 0 && <Tooltip text={updatesLabel} side="right">
    <PlainButton aria-label={updatesLabel} aria-haspopup="dialog" onClick={() => review(updates)}
      className="ui-press absolute end-1 top-1 flex h-5.5 items-center gap-0.5 rounded-control border-0 bg-info-soft px-2 text-xs font-semibold text-info">
      <ArrowUpIcon size={12} />{updates.length}
    </PlainButton>
  </Tooltip>;

  if (onPhone()) return <div className="phone-settings">
    <header>
      <h2>Settings</h2>
      <IconButton label="Back to app" side="bottom" onClick={() => { void navigate({ to: paths.home, search: lastHome }); }}><XIcon size={16} /></IconButton>
    </header>
    <SearchField page label="Search settings" value={query} onValueChange={onQuery} />
    {query.trim() ? <div className="page-content"><SettingsSearch query={query.trim()} onOpen={onOpen} /></div>
      : <nav aria-label="Settings pages">
        {pageSections.map(({ label, ids }) => <section key={label}>
          <h3 className="ui-group-label">{label}</h3>
          <ul className="ui-dividers">
            {ids.map((id) => {
              const Icon = pages[id].icon;
              return <li key={id} className="relative">
                <Link to={paths.settings} search={{ panel: id }} activeOptions={{ exact: true, includeSearch: true }}>
                  <Icon size={20} />{pages[id].title}<ChevronRightIcon size={16} />
                </Link>
                {id === 'providers' && updatesButton}
              </li>;
            })}
          </ul>
        </section>)}
      </nav>}
  </div>;

  return <div className="context-sidebar-content grid content-start gap-0.5 pt-2">
    <SidebarAction data-row="" icon={<ArrowRightIcon size={16} className="rotate-180" />} onClick={() => { void navigate({ to: paths.home, search: lastHome }); }}>Back to app</SidebarAction>
    <SearchField ref={search} className="mt-2 mb-1" label="Search settings" shortcut="/" value={query} onValueChange={onQuery} />
    <nav aria-label="Settings pages" className="grid gap-0.5">
      {pageSections.map(({ label, ids }) => <div key={label} className="grid gap-0.5">
        <SidebarGroupHeading>{label}</SidebarGroupHeading>
        {ids.map((id) => {
          const Icon = pages[id].icon;
          return <div key={id} className="relative flex min-w-0">
            <PageLink id={id} current={page !== id ? undefined : selected ? 'true' : 'page'} onClick={() => onQuery('')}>
              <Icon size={16} className="shrink-0" />{pages[id].title}
            </PageLink>
            {id === 'providers' && updatesButton}
          </div>;
        })}
      </div>)}
    </nav>
  </div>;
}

/** `Link` marks the page in the address as current, even while search results cover it. */
function PageLink({ id, current, onClick, children }: { id: PageId; current?: 'true' | 'page'; onClick(): void; children: ReactNode }) {
  const link = useLinkProps({ to: paths.settings, search: { panel: id }, onClick, className: 'section-link section-item w-full' });
  return <a {...link} data-row="" data-status={current && 'active'} aria-current={current}>{children}</a>;
}

function ProviderPanel({ title, selected }: { title: string; selected?: Provider }) {
  const query = useProviderSettings();
  const change = useChangeProviderSettings();
  const settings = query.data;
  const busy = Boolean(settings?.loadError) || change.isPending;
  const notice = (content: ReactNode) => <>
    <PageHeading title={title} id="settings-panel" />
    {content}
  </>;

  if (workbenchClient.mode === 'preview') return notice(<EmptyState title="Available in Yokai desktop" icon={<TerminalIcon size={16} />}
    description="Open the desktop app to set up providers on this device." />);
  if (query.isPending) return notice(<Loading>Loading provider settings</Loading>);
  if (query.isError || !settings) return notice(<Notice title="Provider settings could not be loaded"
    actions={<Button variant="secondary" onClick={() => { void query.refetch(); }}><RetryIcon size={16} />Try again</Button>}>{query.error?.message}</Notice>);

  return <ProvidersView settings={settings} selected={selected} busy={busy} onChange={change.mutate}
    error={settings.loadError ?? change.error?.message}
    saved={change.isSuccess && change.variables.kind === 'save' && change.variables.args.provider === selected} />;
}
