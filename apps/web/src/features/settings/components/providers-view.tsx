import { Link } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import type { ProviderId, SettingsSnapshot } from '@yokai/workbench-contract';
import { Button, PageHeading, StatusLabel, Notice } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { AgentLogo } from '../../sessions';
import { useSetup, useSetupAction } from '../data/settings-queries';
import type { SettingsChange } from '../data/settings-queries';
import { isReady, providerStatus } from '../model/provider-status';
import { checkedText } from '../model/checked-text';
import { useSettingGroups } from '../data/use-setting-groups';
import { SettingRows, SettingSection, SettingSections } from './rows';
import { ProviderDetail } from './provider-detail';

const groups = [
  { label: 'Agents', panel: 'external', ids: externalAgentProvider.options },
  { label: 'Local models', panel: 'local', ids: offeredNativeAgents },
] as const;
const offered = groups.filter(({ ids }) => ids.length > 0);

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
  const updates = useSettingGroups('providers').groups.providers?.flatMap(({ rows }) => rows) ?? [];
  const checking = check.isPending || Boolean(setup?.checking);
  const ready = setup?.providers.filter((state) => isReady(settings, state)).length;
  const checked = checking ? 'Checking for updates'
    : setup?.checkFailed ? 'Some versions could not be checked.' : checkedText(setup?.checkedAt);

  return <>
    <PageHeading title="Providers" id="settings-panel"
      description={ready === undefined ? 'Checking this computer' : `${ready} of ${setup?.providers.length} ready.`} />
    {[error, query.error?.message, check.error?.message].map((message) => message &&
      <Notice key={message}>{message}</Notice>)}
    <SettingSections>
      <SettingSection label="Agents and models" id="settings-providers" hideLabel>
        <div className="grid min-w-0 @2xl:grid-cols-[12rem_minmax(0,1fr)]">
          <nav aria-label="Providers" className="grid content-start -mx-2 gap-4 py-3 @2xl:me-0 @2xl:pe-4">
            {offered.map(({ label, panel, ids }) => <div key={panel} className="grid gap-0.5">
              {offered.length > 1 && <h3 className="ui-group-label px-2 py-1">{label}</h3>}
              {ids.map((id) => {
                const status = providerStatus(settings, setup, id);
                return <Link key={id} to={paths.settings} search={{ panel, provider: id }} resetScroll={false}
                  aria-current={selected === id ? 'true' : undefined}
                  className="flex min-h-12 min-w-0 items-center gap-3 rounded-control px-2 py-1 text-ink no-underline hover:bg-raised aria-[current]:bg-selected">
                  <AgentLogo provider={id} size={16} />
                  <span className="grid min-w-0">
                    <span className="text-ui font-medium">{agentProviderNames[id]}</span>
                    <span aria-hidden="true" className="text-xs tabular-nums"><StatusLabel indicator={status.indicator}>{status.label}</StatusLabel></span>
                  </span>
                </Link>;
              })}
            </div>)}
          </nav>
          <ProviderDetail key={selected} provider={selected} settings={settings} setup={setup} busy={busy} saved={saved} onChange={onChange} />
        </div>
      </SettingSection>
      <SettingSection label="Updates" id="settings-updates">
        <SettingRows rows={[...updates, {
          id: 'versions', label: 'Provider versions', description: <span role="status">{checked}</span>,
          control: <Button variant="secondary" disabled={checking} onClick={() => check.mutate({ kind: 'check' })}>
            {checking ? 'Checking' : 'Check for updates'}
          </Button>,
        }]} />
      </SettingSection>
    </SettingSections>
  </>;
}
