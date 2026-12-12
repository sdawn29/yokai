import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, SettingsSnapshot, SetupSnapshot } from '@yokai/workbench-contract';
import { PageGroup, PageHeading, SegmentedControl, SegmentedControlItem, StatusLabel, Switch } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { AgentLogo } from '../../sessions';
import type { SettingsChange } from '../data/settings-queries';
import { canInstall, providerStatus } from '../model/provider-status';
import { SetupList } from './setup-list';

export function ProviderOverview({ settings, setup, busy, onChange }: {
  settings: SettingsSnapshot;
  setup?: SetupSnapshot;
  busy: boolean;
  onChange(change: SettingsChange): void;
}) {
  const [kind, setKind] = useState<'all' | 'agents' | 'local'>('all');
  const providers = [...externalAgentProvider.options, ...nativeAgentProvider.options];
  const shown = kind === 'agents' ? externalAgentProvider.options : kind === 'local' ? nativeAgentProvider.options : providers;
  const ready = providers.filter((provider) => providerStatus(settings, provider).indicator === 'on').length;
  const recommended = setup?.steps.filter((step) => providerStatus(settings, step.provider).indicator !== 'off' &&
    (canInstall(settings, step) || setup.installing?.id === step.id || setup.failure?.id === step.id)) ?? [];

  const row = (provider: ExternalAgentProvider | NativeAgentProvider) => {
    const status = providerStatus(settings, provider);
    const external = externalAgentProvider.safeParse(provider);
    const enabled = external.success ? settings.external[external.data].enabled : settings.local[provider as NativeAgentProvider].enabled;
    return <li key={provider} className="ui-row gap-3 py-0 ps-0 pe-3.5">
      <Link to={paths.settings} search={{ panel: external.success ? 'external' : 'local', provider }}
        aria-label={agentProviderNames[provider]} aria-describedby={'provider-kind-' + provider}
        className="ui-focus-inside flex min-w-0 flex-1 items-center gap-3 rounded-control px-3.5 py-2.5 text-ink no-underline hover:bg-raised">
        <span className="ui-emblem shrink-0"><AgentLogo provider={provider} /></span>
        <span className="grid min-w-0 gap-0.5">
          <span className="truncate text-ui font-medium">{agentProviderNames[provider]}</span>
          <span id={'provider-kind-' + provider} className="truncate text-xs text-subtle">{external.success ? 'Agent' : 'Local model'}</span>
        </span>
      </Link>
      <StatusLabel tint indicator={status.indicator}>{status.label}</StatusLabel>
      <Switch aria-label={'Enable ' + agentProviderNames[provider]} checked={enabled} readOnly={busy}
        onCheckedChange={(next) => onChange(external.success
          ? { kind: 'enable', args: { provider: external.data, enabled: next } }
          : { kind: 'save', args: { provider: provider as NativeAgentProvider, enabled: next } })} />
    </li>;
  };

  return <>
    <PageHeading title="Providers" id="settings-panel" description={`Agents and local models that can answer in a thread. ${ready} of ${providers.length} set up on this computer.`} />
    {setup && recommended.length > 0 && <PageGroup label="Recommended" id="recommended-setup">
      <SetupList settings={settings} setup={setup} steps={recommended} compact />
    </PageGroup>}
    <PageGroup label="All providers" id="all-providers" action={<SegmentedControl aria-label="Show" value={kind}
      onValueChange={(next) => { if (next === 'all' || next === 'agents' || next === 'local') setKind(next); }}
      className="flex gap-0.5 rounded-control bg-inset p-0.5">
      {([['all', 'All'], ['agents', 'Agents'], ['local', 'Local models']] as const).map(([value, label]) =>
        <SegmentedControlItem key={value} value={value}
          className="ui-control min-h-6 rounded-md border-0 bg-transparent px-2 text-xs text-muted hover:text-ink aria-checked:bg-selected aria-checked:font-semibold aria-checked:text-ink">{label}</SegmentedControlItem>)}
    </SegmentedControl>}>
      <ul className="ui-list">{shown.map(row)}</ul>
    </PageGroup>
  </>;
}
