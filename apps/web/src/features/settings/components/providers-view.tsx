import { Link } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import type { ProviderId, SettingsSnapshot } from '@yokai/workbench-contract';
import { Button, PageHeading, StatusLabel, SwitchRow } from '@yokai/ui';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { paths } from '../../../config/constants';
import { AgentLogo } from '../../sessions';
import { useSetup, useSetupAction } from '../data/settings-queries';
import type { SettingsChange } from '../data/settings-queries';
import { isReady, providerStatus } from '../model/provider-status';
import { checkedText } from '../model/checked-text';
import { ProviderDetail } from './provider-detail';

const groups = [
  { label: 'Agents', panel: 'external', ids: externalAgentProvider.options },
  { label: 'Local models', panel: 'local', ids: nativeAgentProvider.options },
] as const;

/** Every provider in one list, with the selected one beside it. */
export function ProvidersView({ settings, selected, busy, saved, error, onChange }: {
  settings: SettingsSnapshot;
  selected: ProviderId;
  busy: boolean;
  saved: boolean;
  error?: string;
  onChange(change: SettingsChange): void;
}) {
  const query = useSetup();
  const setup = query.data;
  const check = useSetupAction();
  const { notifyUpdates } = usePreferences();
  const preferences = useSetPreferences();
  const checking = check.isPending || Boolean(setup?.checking);
  const ready = setup?.providers.filter((state) => isReady(settings, state)).length;
  const checked = checking ? 'Checking for updates…'
    : setup?.checkFailed ? 'Some versions could not be checked.' : checkedText(setup?.checkedAt);

  return <>
    <PageHeading title="Providers" id="settings-panel"
      description={ready === undefined ? 'Checking this computer…' : `${ready} of ${setup?.providers.length} ready. ${checked}`}
      actions={<Button variant="secondary" disabled={checking} onClick={() => check.mutate({ kind: 'check' })}>
        {checking ? 'Checking…' : 'Check for updates'}
      </Button>} />
    {[error, query.error?.message, check.error?.message].map((message) => message &&
      <p key={message} role="alert" className="ui-surface p-3 text-ui">{message}</p>)}
    <ul className="ui-list">
      <li className="ui-row block px-1 py-1">
        <SwitchRow label="Notify me about updates" description="Checks when Yokai starts and once a day."
          checked={notifyUpdates} onChange={(next) => preferences.mutate({ notifyUpdates: next })} />
      </li>
    </ul>
    <div className="ui-list grid overflow-hidden @2xl:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Providers" className="grid content-start gap-4 bg-sidebar p-2">
        {groups.map(({ label, panel, ids }) => <div key={panel} className="grid gap-0.5">
          <h2 className="ui-group-label px-2 py-1">{label}</h2>
          {ids.map((id) => {
            const status = providerStatus(settings, setup, id);
            return <Link key={id} to={paths.settings} search={{ panel, provider: id }} resetScroll={false}
              aria-current={selected === id ? 'true' : undefined}
              className="ui-focus-inside flex min-h-12 items-center gap-3 rounded-control px-2 py-1 text-ink no-underline hover:bg-raised aria-[current]:bg-selected">
              <AgentLogo provider={id} size={18} />
              <span className="grid min-w-0">
                <span className="truncate text-ui font-medium">{agentProviderNames[id]}</span>
                <span aria-hidden="true" className="text-xs tabular-nums"><StatusLabel indicator={status.indicator}>{status.label}</StatusLabel></span>
              </span>
            </Link>;
          })}
        </div>)}
      </nav>
      <ProviderDetail key={selected} provider={selected} settings={settings} setup={setup} busy={busy} saved={saved} onChange={onChange} />
    </div>
  </>;
}
