import { Link } from '@tanstack/react-router';
import { z } from 'zod';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { LayoutSettings } from './components/layout-settings';
import { ProviderSettings } from './components/provider-settings';

export const settingsPanel = z.enum(['layout', 'external', 'local']);
export type SettingsPanel = z.infer<typeof settingsPanel>;
const panelNames = { layout: 'Layout', external: 'External agents', local: 'Local models' } satisfies Record<SettingsPanel, string>;

export function SettingsPage({ panel }: { panel: SettingsPanel }) {
  return <WorkspaceFrame section="Settings" title="Settings" sidebar={
    <nav aria-label="Settings pages">
      {settingsPanel.options.map((id) => <Link key={id} to={paths.settings}
        search={{ panel: id }}
        activeOptions={{ exact: true, includeSearch: true }} className="section-link" aria-current={panel === id ? 'page' : undefined}>{panelNames[id]}</Link>)}
    </nav>
  }>
    {panel === 'layout' ? <LayoutSettings /> : <ProviderSettings key={panel} panel={panel} title={panelNames[panel]} />}
  </WorkspaceFrame>;
}
