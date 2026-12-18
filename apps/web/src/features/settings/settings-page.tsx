import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import { ArrowUpIcon, Button, ArrowRightIcon, EmptyState, PageHeading, SearchField, TerminalIcon, Tooltip } from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { SidebarAction, SidebarGroupHeading } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useSessionPreview } from '../sessions';
import { CommitPromptField } from './components/commit-prompt-field';
import { InstructionsField } from './components/instructions-field';
import { ModelDefaults } from './components/model-defaults';
import { ProjectSettings } from './components/project-settings';
import { ProvidersView } from './components/providers-view';
import { SettingGroups } from './components/rows';
import { SettingsSearch } from './components/settings-search';
import { ShortcutSettings } from './components/shortcut-settings';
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
  const title = needle ? 'Search' : pages[page].title;

  function open(next: PageId, project?: string) {
    setQuery('');
    setProjectId(project);
    void navigate({ to: paths.settings, search: { panel: next } });
  }

  return <WorkspaceFrame section="Settings" title={title} parent="Settings" heading={false}
    sidebar={<SettingsNavigation page={needle ? undefined : page} selected={selected} query={query} onQuery={setQuery} />}>
    <section className="page-content page-centered @container" aria-labelledby="settings-panel">
      {needle ? <SettingsSearch query={needle} onOpen={open} />
        : page === 'providers' ? <ProviderPanel title={title} selected={selected ?? 'claude'} />
        : <Page key={page} page={page} projectId={projectId} onProject={setProjectId} />}
    </section>
  </WorkspaceFrame>;
}

function Page({ page, projectId, onProject }: { page: PageId; projectId?: string; onProject(id?: string): void }) {
  const { groups, message, error } = useSettingGroups(page);
  const shown = groups[page] ?? [];

  return <>
    <PageHeading title={pages[page].title} id="settings-panel" description={pages[page].description} />
    {error && <p role="alert" className="ui-surface p-3 text-ui">{error.message}</p>}
    <p role="status" className="text-xs text-muted empty:-mt-6">{message}</p>
    {page === 'instructions' && <InstructionsField />}
    {page === 'shortcuts' && <ShortcutSettings />}
    {page === 'projects' && <ProjectSettings openId={projectId} onOpen={onProject} />}
    {page === 'permissions' ? <>
      <SettingGroups groups={shown.slice(0, 1)} />
      <TrustedFolders />
      <SettingGroups groups={shown.slice(1)} />
    </> : page === 'defaults' ? <>
      <SettingGroups groups={shown.slice(0, 1)} />
      <ModelDefaults />
      <SettingGroups groups={shown.slice(1)} />
    </> : <SettingGroups groups={shown} />}
    {page === 'instructions' && <CommitPromptField />}
  </>;
}

/** Search, then every page in its group. A provider's own page keeps Providers marked. */
function SettingsNavigation({ page, selected, query, onQuery }: {
  page?: PageId; selected?: Provider; query: string; onQuery(query: string): void;
}) {
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      // Typed as text in a field, and a dialog keeps the keys pressed over it.
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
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

  return <div className="context-sidebar-content grid content-start gap-0.5 pt-3">
    <SidebarAction data-row="" icon={<ArrowRightIcon size={16} className="rotate-180" />} onClick={() => { void navigate({ to: paths.home, search: lastHome }); }}>Back to app</SidebarAction>
    <SearchField ref={search} className="mt-2 mb-1" label="Search settings" shortcut="/" value={query} onValueChange={onQuery} />
    <nav aria-label="Settings pages" className="grid gap-0.5">
      {pageSections.map(({ label, ids }) => <div key={label} className="grid gap-0.5">
        <SidebarGroupHeading>{label}</SidebarGroupHeading>
        {ids.map((id) => {
          const Icon = pages[id].icon;
          return <div key={id} className="relative flex min-w-0">
            <Link to={paths.settings} search={{ panel: id }} onClick={() => onQuery('')} data-row=""
              activeOptions={{ exact: true, includeSearch: true }} className="section-link section-item w-full"
              aria-current={page !== id ? undefined : selected ? 'true' : 'page'}>
              <Icon size={16} className="shrink-0" />{pages[id].title}
            </Link>
            {id === 'providers' && updates.length > 0 && <Tooltip text={updatesLabel} side="right">
              <button type="button" aria-label={updatesLabel} aria-haspopup="dialog" onClick={() => review(updates)}
                className="ui-press absolute end-1 top-1 flex h-5.5 items-center gap-0.5 rounded-control border-0 bg-info-soft px-1.5 text-xs font-semibold text-info">
                <ArrowUpIcon size={12} />{updates.length}
              </button>
            </Tooltip>}
          </div>;
        })}
      </div>)}
    </nav>
  </div>;
}

function ProviderPanel({ title, selected }: { title: string; selected: Provider }) {
  const query = useProviderSettings();
  const change = useChangeProviderSettings();
  const settings = query.data;
  const busy = Boolean(settings?.loadError) || change.isPending;
  const notice = (content: ReactNode) => <>
    <PageHeading title={title} id="settings-panel" />
    {content}
  </>;

  if (workbenchClient.mode === 'preview') return notice(<EmptyState title="Available in Yokai desktop" icon={<TerminalIcon size={17} />}
    description="Open the desktop app to set up providers on this device." />);
  if (query.isPending) return notice(<p className="loading-placeholder ui-surface p-4 text-ui text-muted" role="status">Loading provider settings</p>);
  if (query.isError || !settings) return notice(<div className="ui-surface flex flex-wrap items-center gap-2 p-4">
    <p role="alert" className="text-ui">{query.error?.message ?? 'Provider settings are unavailable.'}</p>
    <Button variant="secondary" onClick={() => { void query.refetch(); }}>Retry</Button>
  </div>);

  return <ProvidersView settings={settings} selected={selected} busy={busy} onChange={change.mutate}
    error={settings.loadError ?? change.error?.message}
    saved={change.isSuccess && change.variables.kind === 'save' && change.variables.args.provider === selected} />;
}
