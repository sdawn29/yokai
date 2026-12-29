import { useNavigate } from '@tanstack/react-router';
import { agentProviderNames, externalAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import type { ProviderId, SettingsSnapshot } from '@yokai/workbench-contract';
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger, Button, ChevronRightIcon, PageHeading, StatusLabel, Notice,
} from '@yokai/ui';
import { paths } from '../../../config/constants';
import { AgentLogo } from '../../sessions';
import { useSetup, useSetupAction } from '../data/settings-queries';
import type { SettingsChange } from '../data/settings-queries';
import { isReady, providerStatus } from '../model/provider-status';
import { checkedText } from '../model/checked-text';
import { useSettingGroups } from '../data/use-setting-groups';
import { SettingCard, SettingRows, SettingSection, SettingSections } from './rows';
import { about, ProviderDetail } from './provider-detail';

const groups = [
  { label: 'Agents', panel: 'external', ids: externalAgentProvider.options },
  { label: 'Local models', panel: 'local', ids: offeredNativeAgents },
] as const;
const offered = groups.filter(({ ids }) => ids.length > 0);

/** Every provider in one list. The one in the address is open in its place. */
export function ProvidersView({ settings, selected, busy, saved, error, onChange }: {
  settings: SettingsSnapshot;
  selected?: ProviderId;
  busy: boolean;
  saved: boolean;
  error?: string;
  onChange(change: SettingsChange): void;
}) {
  const navigate = useNavigate();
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
      {offered.map(({ label, panel, ids }) => <SettingSection key={panel} label={label} id={`settings-${panel}`} hideLabel={offered.length === 1}>
        <SettingCard>
          <Accordion value={selected ? [selected] : []} className="w-full max-w-none border-0" onValueChange={(open) => {
            const provider = ids.find((id) => open.includes(id));
            void navigate({ to: paths.settings, search: provider ? { panel, provider } : { panel: 'providers' }, resetScroll: false, replace: true });
          }}>
            {ids.map((id) => {
              const status = providerStatus(settings, setup, id);
              return <AccordionItem key={id} value={id} className="border-0 not-first:rule-t">
                <AccordionHeader>
                  <AccordionTrigger aria-label={agentProviderNames[id]} aria-description={status.label}
                    className="group flex min-h-12 w-full min-w-0 items-center gap-3 rounded-none px-4 py-2 text-start text-ink hover:bg-raised after:hidden">
                    <AgentLogo provider={id} size={16} />
                    <span className="grid min-w-0 flex-1">
                      <span className="text-ui font-medium">{agentProviderNames[id]}</span>
                      <span className="text-xs font-normal text-muted">{about[id]}</span>
                    </span>
                    <span className="shrink-0 text-xs font-normal tabular-nums"><StatusLabel indicator={status.indicator}>{status.label}</StatusLabel></span>
                    <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />
                  </AccordionTrigger>
                </AccordionHeader>
                <AccordionPanel className="p-0 text-ink">
                  <ProviderDetail provider={id} settings={settings} setup={setup} busy={busy} saved={saved} onChange={onChange} />
                </AccordionPanel>
              </AccordionItem>;
            })}
          </Accordion>
        </SettingCard>
      </SettingSection>)}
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
