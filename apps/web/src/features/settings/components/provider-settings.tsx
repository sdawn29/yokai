import { Link } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, SettingsSnapshot } from '@yokai/workbench-contract';
import { Button, EmptyState, StatusLabel, Switch } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { AgentLogo } from '../../sessions';
import { useChangeProviderSettings, useProviderSettings } from '../data/settings-queries';
import type { SettingsChange } from '../data/settings-queries';
import { LocalProviderForm } from './local-provider-form';

export function ProviderSettings({ panel, provider = 'cursor' }: {
  panel: 'external' | 'local'; provider?: ExternalAgentProvider;
}) {
  const query = useProviderSettings();
  const change = useChangeProviderSettings();
  const settings = query.data;
  const busy = Boolean(settings?.loadError) || change.isPending;

  return <>
    {workbenchClient.mode === 'preview' ? <EmptyState heading="h3" title="Available in Yokai desktop"
      description="Open the desktop app to configure providers on this device." />
      : query.isPending ? <p className="ui-surface p-4 text-sm text-muted" role="status">Loading provider settings…</p>
      : query.isError ? <div className="ui-surface flex flex-wrap items-center gap-2 p-4">
        <p role="alert" className="text-sm">{query.error.message}</p>
        <Button variant="secondary" onClick={() => { void query.refetch(); }}>Retry</Button>
      </div> : settings && <>
        {settings.loadError && <p role="alert" className="ui-surface p-3 text-sm">{settings.loadError}</p>}
        {change.error && <p role="alert" className="ui-surface p-3 text-sm">{change.error.message}</p>}
        {panel === 'external' ? <ExternalProviders selected={provider} providers={settings.external} busy={busy} onChange={change.mutate} />
          : <div className="grid min-w-0 gap-3 @min-[48rem]:grid-cols-2">{nativeAgentProvider.options.map((provider) =>
            <LocalProviderForm key={provider} provider={provider} settings={settings.local[provider]} busy={busy}
              saved={change.isSuccess && change.variables.kind === 'save' && change.variables.args.provider === provider}
              onSave={(args) => change.mutate({ kind: 'save', args })} />)}</div>}
      </>}
  </>;
}

function ExternalProviders({ selected, providers, busy, onChange }: {
  selected: ExternalAgentProvider;
  providers: SettingsSnapshot['external'];
  busy: boolean;
  onChange: (change: SettingsChange) => void;
}) {
  const config = providers[selected];
  const name = agentProviderNames[selected];

  return <div className="ui-surface grid min-w-0 overflow-hidden @min-[36rem]:grid-cols-[minmax(12rem,1fr)_minmax(0,2.25fr)]">
    <nav aria-label="Agent providers" className="rule-b grid content-start gap-0.5 bg-inset p-2 @min-[36rem]:border-e @min-[36rem]:border-b-0 @min-[36rem]:border-line">
      {externalAgentProvider.options.map((provider) => {
        const entry = providers[provider];
        return <div key={provider} className="flex min-w-0 items-center rounded-control pe-2 hover:bg-raised has-[[aria-current=page]]:bg-selected">
          <Link to={paths.settings} search={{ panel: 'external', provider }}
            activeOptions={{ exact: true, includeSearch: true }} aria-current={selected === provider ? 'page' : undefined}
            aria-label={agentProviderNames[provider]} aria-describedby={'provider-status-' + provider}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-2.5 py-2.5 text-[13px] no-underline">
            <span className="shrink-0"><AgentLogo provider={provider} /></span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate font-medium text-ink">{agentProviderNames[provider]}</span>
              <span id={'provider-status-' + provider} className="flex items-center gap-1.5 text-xs text-muted">
                <span aria-hidden="true" className="ui-status-dot" data-indicator={providerIndicator(entry)} />
                {providerStatus(entry)}
              </span>
            </span>
          </Link>
          <Switch aria-label={'Enable ' + agentProviderNames[provider]} checked={entry.enabled} readOnly={busy}
            onCheckedChange={(enabled) => onChange({ kind: 'enable', args: { provider, enabled } })} />
        </div>;
      })}
    </nav>
    <section aria-labelledby="selected-provider" className="min-w-0">
      <header className="rule-b flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="ui-emblem"><AgentLogo provider={selected} /></span>
          <h3 id="selected-provider" className="ui-section-title">{name}</h3>
        </div>
        <StatusLabel indicator={providerIndicator(config)}>
          {providerStatus(config)}
        </StatusLabel>
      </header>
      <div className="grid gap-3 px-4 py-4">
        <div>
          <h4 className="text-sm font-medium">Executable path</h4>
          <p className="mt-0.5 text-xs text-muted">
            {config.overridden ? 'Set by the launch environment.' : config.custom ? 'Custom path on this device.' : 'Default path on this device.'}
          </p>
        </div>
        <code className="ui-inset block min-w-0 wrap-anywhere px-2.5 py-2 font-mono text-xs text-ink">{config.path}</code>
        <div className="flex flex-wrap justify-end gap-1.5">
          {config.custom && !config.overridden && <Button variant="secondary" disabled={busy}
            aria-label={'Reset ' + name + ' executable'}
            onClick={() => onChange({ kind: 'reset', args: { provider: selected } })}>Use default</Button>}
          <Button variant="secondary" disabled={busy || config.overridden} aria-label={'Choose ' + name + ' executable'}
            onClick={() => onChange({ kind: 'choose', args: { provider: selected } })}>Choose file</Button>
        </div>
      </div>
      <p className="rule-t px-4 py-3 text-xs text-muted">Install {name} and sign in through its CLI.</p>
    </section>
  </div>;
}

function providerIndicator({ enabled, available }: SettingsSnapshot['external'][ExternalAgentProvider]) {
  if (!enabled) return 'off';
  return available ? 'on' : 'attention';
}

function providerStatus({ enabled, available }: SettingsSnapshot['external'][ExternalAgentProvider]) {
  if (!enabled) return 'Disabled';
  return available ? 'Executable found' : 'Executable unavailable';
}
