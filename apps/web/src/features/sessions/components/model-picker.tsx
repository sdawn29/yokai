import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { agentProviderNames, isExternalAgent } from '@yokai/workbench-contract';
import type { AgentModelConfiguration, AgentModelSettings, AgentProvider, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, ContextIcon, EffortIcon, GhostIcon, GroupedPicker, Loading, Notice, PlusIcon, RetryIcon } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { useModelSettings } from '../data/agent-queries';
import type { AgentChoices } from '../data/model-choices';
import { AgentLogo } from './agent-logo';
import { useHint } from '../../shortcuts';

const settingRows = {
  effort: { label: 'Effort', icon: <EffortIcon size={16} /> },
  contextLength: { label: 'Context', icon: <ContextIcon size={16} /> },
} as const;
const settingKeys = ['effort', 'contextLength'] as const;

function providerIcon(provider: AgentProvider) {
  return provider === 'mock' ? <GhostIcon size={16} /> : <AgentLogo provider={provider} />;
}

/** A saved level in words while the agent has not listed its own. Older threads can hold `default`, which says nothing. */
function levelName(key: (typeof settingKeys)[number], id?: string) {
  if (!id || id === 'default') return undefined;
  const size = id.replace(/^(\d+(?:\.\d+)?)([km])$/i, (_, count: string, unit: string) => count + unit.toUpperCase());
  return key === 'effort' ? size.charAt(0).toUpperCase() + size.slice(1) : size;
}

export function ModelPicker({ agents, value, settings, scope, machineId, onValueChange, disabled }: {
  agents: readonly AgentChoices[];
  value: string;
  settings?: AgentModelSettings;
  scope?: WorkspaceScope;
  machineId?: string;
  onValueChange(value: string, settings?: AgentModelSettings): void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hint = useHint('composer.model').text;
  const groups = agents.map(({ provider, items }) => ({ id: provider, label: agentProviderNames[provider], icon: providerIcon(provider), items }));
  const active = agents.flatMap(({ provider, items }) => items.map((item) => ({ provider, item }))).find(({ item }) => item.value === value);
  const confirmed = active?.item.configuration;
  const listed = confirmed ?? active?.item.previewConfiguration;
  // Only a model missing from the loaded list is looked up. Any other already has its settings.
  const request = active?.item.preview && !confirmed && isExternalAgent(active.provider)
    ? { provider: active.provider, ...(scope && { scope }), ...(machineId && { machineId }), ...(active.item.modelId && { modelId: active.item.modelId }) }
    : undefined;
  const unnamed = settingKeys.some((key) => settings?.[key] && !listed?.[key]);
  const { data: discovered, error, isFetching, refetch } = useModelSettings(request, Boolean(request && (open || unnamed) && !disabled));
  const models: AgentModelConfiguration | undefined = discovered ?? listed;

  /** What the thread runs with, then what was chosen for it, then the model's own. */
  function current(key: (typeof settingKeys)[number]) {
    const choices = models?.[key];
    return confirmed?.[key]?.current ?? choices?.options.find(({ id }) => id === settings?.[key])?.id ?? choices?.current;
  }
  const rows = settingKeys.flatMap((key) => {
    const choices = models?.[key];
    // One level alone is no choice, unless the agent has not said which it uses.
    if (!choices || choices.options.length <= (key === 'effort' && choices.current ? 1 : 0)) return [];
    return [{
      id: key, ...settingRows[key], value: current(key), options: choices.options.map(({ id, name }) => ({ value: id, label: name })),
      onChange: (next: string) => {
        const kept = Object.fromEntries(settingKeys.flatMap((other) => { const id = current(other); return id ? [[other, id]] : []; }));
        onValueChange(value, { ...kept, [key]: next });
      },
    }];
  });
  const effort = models?.effort?.options.find(({ id }) => id === current('effort'))?.name ?? (models ? undefined : levelName('effort', settings?.effort));
  return <div className="inline-flex min-w-0 max-w-full items-center">
    <GroupedPicker label="Model" hint={{ text: 'Choose model', shortcut: hint }} searchLabel="Search agents or models"
      value={value} disabled={disabled} groups={groups} onOpenChange={setOpen} onValueChange={(next) => onValueChange(next)}
      triggerDetail={effort} settings={rows}
      settingsNotice={rows.length ? undefined : request && isFetching ? <Loading size="line" className="min-h-control px-2">Loading settings</Loading>
        : request && error ? <div className="grid gap-1 p-1">
          <Notice form="line">{error.message}</Notice>
          <Button type="button" variant="secondary" className="justify-self-end" onClick={() => { void refetch(); }}><RetryIcon size={16} />Retry</Button>
        </div> : undefined}
      // Only what can answer is listed, so this is the way to the rest.
      footer={(close) => <Link to={paths.settings} search={{ panel: 'providers' }} onClick={close}
        className="flex min-h-control items-center gap-2 rounded-control px-2 text-ui text-muted no-underline hover:bg-selected hover:text-ink">
        <PlusIcon size={16} />Add providers
      </Link>} />
  </div>;
}
