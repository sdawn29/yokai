import { Link } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, SettingsSnapshot, SetupSnapshot } from '@yokai/workbench-contract';
import { Button, ChevronLeftIcon, PageGroup, StatusLabel, Switch } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { AgentLogo } from '../../sessions';
import type { SettingsChange } from '../data/settings-queries';
import { providerStatus } from '../model/provider-status';
import { LocalProviderForm } from './local-provider-form';
import { SetupChecklist } from './setup-checklist';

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
  const steps = setup?.steps.filter((step) => step.provider === provider) ?? [];
  const done = steps.filter((step) => step.state === 'done').length;

  return <>
    <Link to={paths.settings} search={{ panel: 'providers' }} className="ui-control -ms-2 -mb-3 inline-flex min-h-control w-fit items-center gap-1 rounded-control px-2 text-xs text-muted no-underline hover:bg-raised hover:text-ink">
      <ChevronLeftIcon size={13} aria-hidden="true" />All providers
    </Link>
    <header className="flex flex-wrap items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-field bg-raised"><AgentLogo provider={provider} size={20} /></span>
      <div className="min-w-0 flex-1 basis-40">
        <h1 id="settings-panel" className="ui-page-title wrap-break-word">{name}</h1>
        <div className="text-xs"><StatusLabel indicator={status.indicator}>{status.label}</StatusLabel></div>
      </div>
      <span className="flex items-center gap-2 text-xs text-muted">
        <span aria-hidden="true">{enabled ? 'Enabled' : 'Disabled'}</span>
        <Switch aria-label={'Enable ' + name} checked={enabled} readOnly={busy}
          onCheckedChange={(next) => onChange(external.success
            ? { kind: 'enable', args: { provider: external.data, enabled: next } }
            : { kind: 'save', args: { provider: native, enabled: next } })} />
      </span>
    </header>
    <PageGroup label={setup && done < steps.length ? `Setup · ${done} of ${steps.length} done` : 'Setup'} id="provider-setup"
      action={<Button variant="ghost" disabled={checking} onClick={onCheck}>Check again</Button>}>
      {setupError ? <p role="alert" className="ui-surface p-3 text-ui">{setupError}</p>
        : setup ? <SetupChecklist settings={settings} setup={setup} steps={steps} />
        : <p role="status" className="ui-surface p-3.5 text-ui text-muted">Checking this computer…</p>}
    </PageGroup>
    {external.success
      ? <Details provider={external.data} config={settings.external[external.data]} busy={busy} onChange={onChange} />
      : <PageGroup label="Connection" id="provider-connection">
        <LocalProviderForm key={native} provider={native} settings={settings.local[native]} busy={busy} saved={saved}
          onSave={(args) => onChange({ kind: 'save', args })} />
      </PageGroup>}
  </>;
}

function Details({ provider, config, busy, onChange }: {
  provider: ExternalAgentProvider;
  config: SettingsSnapshot['external'][ExternalAgentProvider];
  busy: boolean;
  onChange(change: SettingsChange): void;
}) {
  const name = agentProviderNames[provider];
  const row = 'ui-row flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2 text-xs';
  return <PageGroup label="Details" id="provider-details">
    <dl className="ui-list">
      <div className={row}>
        <dt className="w-24 shrink-0 text-subtle">Executable</dt>
        <dd className="grid min-w-0 flex-1 basis-48 gap-0.5">
          <code className="bg-transparent p-0 font-mono wrap-anywhere text-ink">{config.path}</code>
          <span className="text-subtle">
            {config.overridden ? 'Set by the launch environment.' : config.custom ? 'Custom path on this device.' : 'Default path on this device.'}
          </span>
        </dd>
        <dd className="ms-auto flex flex-wrap gap-1.5">
          {config.custom && !config.overridden && <Button variant="secondary" disabled={busy}
            aria-label={'Reset ' + name + ' executable'}
            onClick={() => onChange({ kind: 'reset', args: { provider } })}>Use default</Button>}
          <Button variant="secondary" disabled={busy || config.overridden} aria-label={'Choose ' + name + ' executable'}
            onClick={() => onChange({ kind: 'choose', args: { provider } })}>Choose file</Button>
        </dd>
      </div>
      <div className={row}>
        <dt className="w-24 shrink-0 text-subtle">Runs</dt>
        <dd className="min-w-0 flex-1 text-ink">Through its own command-line tool on this computer.</dd>
      </div>
    </dl>
  </PageGroup>;
}
