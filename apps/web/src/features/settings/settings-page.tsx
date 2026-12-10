import { Link } from '@tanstack/react-router';
import { z } from 'zod';
import type { ExternalAgentProvider } from '@yokai/workbench-contract';
import { PageHeading, PanelLeftOpenIcon, SlidersIcon, TerminalIcon } from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { LayoutSettings } from './components/layout-settings';
import { ProviderSettings } from './components/provider-settings';

export const settingsPanel = z.enum(['layout', 'external', 'local']);
export type SettingsPanel = z.infer<typeof settingsPanel>;
const panels = {
  layout: { label: 'Layout', icon: PanelLeftOpenIcon, description: 'Set which sidebars appear and reset their widths.' },
  external: { label: 'Providers', icon: TerminalIcon, description: 'Manage the agents and executables Yokai runs on this device.' },
  local: { label: 'Local models', icon: SlidersIcon, description: 'Enable local providers and configure their model identifiers and loopback ports.' },
} satisfies Record<SettingsPanel, { label: string; icon: typeof TerminalIcon; description: string }>;

export function SettingsPage({ panel, provider }: { panel: SettingsPanel; provider?: ExternalAgentProvider }) {
  const { label: title, description, icon: PanelIcon } = panels[panel];
  return <WorkspaceFrame section="Settings" title="Settings" sidebar={
    <nav aria-label="Settings pages" className="grid gap-0.5">
      {settingsPanel.options.map((id) => {
        const { label, icon: Icon } = panels[id];
        return <Link key={id} to={paths.settings} search={{ panel: id }}
          activeOptions={{ exact: true, includeSearch: true }} className="section-link gap-2.5 py-2 font-medium"
          aria-current={panel === id ? 'page' : undefined}>
          <Icon size={15} className="shrink-0" />{label}
        </Link>;
      })}
    </nav>
  }>
    <section className="page-content grid content-start gap-5" aria-labelledby="settings-panel">
      <PageHeading title={title} id="settings-panel" icon={<PanelIcon size={17} />} description={description} />
      {panel === 'layout' ? <LayoutSettings /> : <ProviderSettings key={panel} panel={panel} provider={provider} />}
    </section>
  </WorkspaceFrame>;
}
