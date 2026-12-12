import { Link } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, SettingsSnapshot, SetupSnapshot } from '@yokai/workbench-contract';
import { Button, ChevronLeftIcon, PageGroup, PageHeading, StatusLabel, Switch } from '@yokai/ui';
import { paths } from '../../../config/constants';
import type { SettingsChange } from '../data/settings-queries';
import { providerStatus } from '../model/provider-status';
import { LocalProviderForm } from './local-provider-form';
import { SetupList } from './setup-list';

export function ProviderDetail({ provider, settings, setup, setupError, checking, busy, saved, onCheck, onChange }: {
  provider: ExternalAgentProvider | NativeAgentProvider;
  settings: SettingsSnapshot;
  setup?: SetupSnapshot;
  setupError?: string;
  checking: boolean;
  busy: boolean;
  saved: boolean;
  onCheck(): void;
  onChange(change: SettingsChange): void;
}) {
  const name = agentProviderNames[provider];
  const status = providerStatus(settings, provider);
  const external = externalAgentProvider.safeParse(provider);
  const native = provider as NativeAgentProvider;
  const enabled = external.success ? settings.external[external.data].enabled : settings.local[native].enabled;

  return <>
    <Link to={paths.settings} search={{ panel: 'providers' }} className="ui-control -ms-2 -mb-3 inline-flex min-h-control w-fit items-center gap-1 rounded-control px-2 text-xs text-muted no-underline hover:bg-raised hover:text-ink">
      <ChevronLeftIcon size={13} aria-hidden="true" />All providers
    </Link>
    <PageHeading title={name} id="settings-panel"
      description={external.success ? 'Runs through its own command-line tool on this computer.' : 'Runs a model on this computer over a loopback port.'}
      metadata={<StatusLabel tint indicator={status.indicator}>{status.label}</StatusLabel>} />
    <div className="ui-list">
      <div className="ui-row justify-between gap-4 px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-ui font-medium">Enabled</p>
          <p className="mt-0.5 text-xs text-muted">Offer {name} in the model picker.</p>
        </div>
        <Switch aria-label={'Enable ' + name} checked={enabled} readOnly={busy}
          onCheckedChange={(next) => onChange(external.success
            ? { kind: 'enable', args: { provider: external.data, enabled: next } }
            : { kind: 'save', args: { provider: native, enabled: next } })} />
      </div>
    </div>
    <PageGroup label="Setup" id="provider-setup"
      action={<Button variant="ghost" disabled={checking} onClick={onCheck}>Check again</Button>}>
      {setupError ? <p role="alert" className="ui-surface p-3 text-ui">{setupError}</p>
        : setup ? <SetupList settings={settings} setup={setup} steps={setup.steps.filter((step) => step.provider === provider)} />
        : <p role="status" className="ui-surface p-3.5 text-ui text-muted">Checking this computer…</p>}
    </PageGroup>
    {external.success
      ? <Executable provider={external.data} config={settings.external[external.data]} busy={busy} onChange={onChange} />
      : <PageGroup label="Connection" id="provider-connection">
        <LocalProviderForm key={native} provider={native} settings={settings.local[native]} busy={busy} saved={saved}
          onSave={(args) => onChange({ kind: 'save', args })} />
      </PageGroup>}
  </>;
}

function Executable({ provider, config, busy, onChange }: {
  provider: ExternalAgentProvider;
  config: SettingsSnapshot['external'][ExternalAgentProvider];
  busy: boolean;
  onChange(change: SettingsChange): void;
}) {
  const name = agentProviderNames[provider];
  return <PageGroup label="Executable" id="provider-executable">
    <div className="ui-surface grid min-w-0 gap-2.5 p-3.5">
      <p className="text-xs text-muted">
        {config.overridden ? 'Set by the launch environment.' : config.custom ? 'Custom path on this device.' : 'Default path on this device.'}
      </p>
      <code className="ui-inset block min-w-0 wrap-anywhere px-2.5 py-2 font-mono text-xs text-ink">{config.path}</code>
      <div className="flex flex-wrap justify-end gap-1.5">
        {config.custom && !config.overridden && <Button variant="secondary" disabled={busy}
          aria-label={'Reset ' + name + ' executable'}
          onClick={() => onChange({ kind: 'reset', args: { provider } })}>Use default</Button>}
        <Button variant="secondary" disabled={busy || config.overridden} aria-label={'Choose ' + name + ' executable'}
          onClick={() => onChange({ kind: 'choose', args: { provider } })}>Choose file</Button>
      </div>
    </div>
  </PageGroup>;
}
