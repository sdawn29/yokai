import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { agentProviderNames, externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import { Button, EmptyState, CommandIcon, PageHeading, PanelLeftOpenIcon, TerminalIcon } from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { SidebarGroupHeading } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { SearchLauncher } from '../command-palette';
import { LayoutSettings } from './components/layout-settings';
import { ProviderDetail } from './components/provider-detail';
import { ProviderOverview } from './components/provider-overview';
import { ShortcutSettings } from './components/shortcut-settings';
import { useChangeProviderSettings, useProviderSettings, useSetup } from './data/settings-queries';

export const settingsPanel = z.enum(['layout', 'shortcuts', 'providers', 'external', 'local']);
export type SettingsPanel = z.infer<typeof settingsPanel>;
type Provider = ExternalAgentProvider | NativeAgentProvider;

export function SettingsPage({ panel, provider }: { panel: SettingsPanel; provider?: Provider }) {
  const selected: Provider | undefined = panel === 'external' ? externalAgentProvider.safeParse(provider).data ?? 'grok'
    : panel === 'local' ? nativeAgentProvider.safeParse(provider).data ?? 'ollama'
    : undefined;
  const title = selected ? agentProviderNames[selected] : panel === 'providers' ? 'Providers' : panel === 'shortcuts' ? 'Shortcuts' : 'Layout';

  return <WorkspaceFrame section="Settings" title={title} parent={selected ? ['Settings', 'Providers'] : 'Settings'} heading={false}
    sidebar={<SettingsNavigation panel={panel} selected={selected} />}>
    <section className="page-content" aria-labelledby="settings-panel">
      {panel === 'layout' ? <>
        <PageHeading title={title} id="settings-panel" description="Choose which sidebars appear and reset their widths." />
        <LayoutSettings />
      </> : panel === 'shortcuts' ? <>
        <PageHeading title={title} id="settings-panel" description="Change the keys that run actions on this device." />
        <ShortcutSettings />
      </> : <ProviderPanel key={selected ?? panel} title={title} selected={selected} />}
    </section>
  </WorkspaceFrame>;
}

/** Layout, Shortcuts and Providers. Every agent and local model lives in the Providers list, so a provider page keeps Providers marked. */
function SettingsNavigation({ panel, selected }: { panel: SettingsPanel; selected?: Provider }) {
  const general = [
    { id: 'layout', label: 'Layout', icon: PanelLeftOpenIcon },
    { id: 'shortcuts', label: 'Shortcuts', icon: CommandIcon },
    { id: 'providers', label: 'Providers', icon: TerminalIcon },
  ] as const;
  const current = (id: typeof general[number]['id']) => panel === id ? 'page' : id === 'providers' && selected ? 'true' : undefined;

  return <>
    <SearchLauncher />
    <nav aria-label="Settings pages" className="grid gap-0.5">
      <SidebarGroupHeading>Settings</SidebarGroupHeading>
      {general.map(({ id, label, icon: Icon }) => <Link key={id} to={paths.settings} search={{ panel: id }}
        activeOptions={{ exact: true, includeSearch: true }} className="section-link section-item"
        aria-current={current(id)}>
        <Icon size={16} className="shrink-0" />{label}
      </Link>)}
    </nav>
  </>;
}

function ProviderPanel({ title, selected }: { title: string; selected?: Provider }) {
  const query = useProviderSettings();
  const setup = useSetup();
  const change = useChangeProviderSettings();
  const settings = query.data;
  const busy = Boolean(settings?.loadError) || change.isPending;
  const notice = (content: ReactNode) => <>
    <PageHeading title={title} id="settings-panel" />
    {content}
  </>;

  if (workbenchClient.mode === 'preview') return notice(<EmptyState title="Available in Yokai desktop" icon={<TerminalIcon size={17} />}
    description="Open the desktop app to set up providers on this device." />);
  if (query.isPending) return notice(<p className="loading-placeholder ui-surface p-4 text-ui text-muted" role="status">Loading provider settings…</p>);
  if (query.isError || !settings) return notice(<div className="ui-surface flex flex-wrap items-center gap-2 p-4">
    <p role="alert" className="text-ui">{query.error?.message ?? 'Provider settings are unavailable.'}</p>
    <Button variant="secondary" onClick={() => { void query.refetch(); }}>Retry</Button>
  </div>);

  return <>
    {settings.loadError && <p role="alert" className="ui-surface p-3 text-ui">{settings.loadError}</p>}
    {change.error && <p role="alert" className="ui-surface p-3 text-ui">{change.error.message}</p>}
    {selected ? <ProviderDetail provider={selected} settings={settings} setup={setup.data} setupError={setup.error?.message}
      checking={setup.isFetching} busy={busy} onCheck={() => { void setup.refetch(); }} onChange={change.mutate}
      saved={change.isSuccess && change.variables.kind === 'save' && change.variables.args.provider === selected} />
      : <ProviderOverview settings={settings} setup={setup.data} busy={busy} onChange={change.mutate} />}
  </>;
}
