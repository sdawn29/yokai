import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { agentProviderNames, isExternalAgent } from '@yokai/workbench-contract';
import type { AgentModelConfiguration, AgentModelSettings, AgentProvider, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, GhostIcon, PickerChoices, PickerSlider, PlusIcon, TabbedPicker, Notice, RetryIcon } from '@yokai/ui';
import type { Actions } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useModelSettings } from '../data/agent-queries';
import type { AgentChoices } from '../data/model-choices';
import { AgentLogo } from './agent-logo';
import { useHint } from '../../shortcuts';

const settingLabels = { effort: 'Effort', contextLength: 'Context length' } as const;
const settingKeys = ['effort', 'contextLength'] as const;
const providerDefault = 'provider-default';
const choicePrefix = 'choice:';

function availableSteps(models?: AgentModelConfiguration | null) {
  return settingKeys.filter((key) => (models?.[key]?.options.length ?? 0) > (key === 'effort' && models?.[key]?.current ? 1 : 0));
}

function providerIcon(provider: AgentProvider) {
  return provider === 'mock' ? <GhostIcon size={16} /> : <AgentLogo provider={provider} />;
}

export function ModelPicker({ agents, value, settings, scope, machineId, switchNotice, onValueChange, onConfigureChange, disabled }: {
  agents: readonly AgentChoices[];
  value: string;
  settings?: AgentModelSettings;
  scope?: WorkspaceScope;
  machineId?: string;
  switchNotice?: string;
  onValueChange(value: string, settings?: AgentModelSettings): void;
  onConfigureChange(configuring: boolean): void;
  disabled?: boolean;
}) {
  const [appliedSettings, setAppliedSettings] = useState<{
    model: string; configuration: AgentModelConfiguration;
  }>();
  const groups = agents.map(({ provider, items }) => ({
    id: provider,
    label: agentProviderNames[provider],
    icon: providerIcon(provider),
    items: items.map((item) => ({ ...item, hasOptions: availableSteps(item.configuration ?? item.previewConfiguration).length > 0 })),
  }));
  const options = new Map(agents.flatMap(({ provider, items }) => items.map((item) => [item.value, { provider, item }] as const)));
  const active = options.get(value);
  const confirmed = active?.item.configuration;
  const applied = appliedSettings?.model === value ? appliedSettings.configuration : undefined;
  const catalog = active?.item.previewConfiguration;
  const request = active?.item.preview && isExternalAgent(active.provider)
    ? { provider: active.provider, ...(scope && { scope }), ...(machineId && { machineId }), ...(active.item.modelId && { modelId: active.item.modelId }) }
    : undefined;
  const needsOptions = !confirmed && settingKeys.some((key) =>
    settings?.[key] && !(applied?.[key] ?? catalog?.[key]));
  const { data: discovered } = useModelSettings(request, Boolean(request && needsOptions && !disabled));
  const selectionDetails = settingKeys.flatMap((key) => {
    const choices = confirmed?.[key] ?? (!confirmed ? discovered?.[key] ?? applied?.[key] ?? catalog?.[key] : undefined);
    const id = confirmed?.[key]?.current ?? settings?.[key] ?? choices?.current;
    const fallback = id?.replace(/^(\d+(?:\.\d+)?)([km])$/i, (_, count: string, unit: string) => count + unit.toUpperCase());
    const formatted = key === 'effort' && fallback ? fallback.charAt(0).toUpperCase() + fallback.slice(1) : fallback;
    const label = choices?.options.find((option) => option.id === id)?.name ?? formatted;
    return label ? [{ key, label: settingLabels[key], value: label }] : [];
  });
  const effort = selectionDetails.find(({ key }) => key === 'effort');
  const adjustable = availableSteps(confirmed ?? discovered ?? applied ?? catalog).length > 0;
  const hint = useHint('composer.model').text;
  return <div className="inline-flex min-w-0 max-w-full items-center">
    <TabbedPicker label="Model" hint={{ text: 'Choose model', shortcut: hint }} groupLabel="Agents" searchLabel="Search agents or models"
      value={value} disabled={disabled}
      onValueChange={onValueChange} groups={groups} selectionDetails={selectionDetails} triggerDetail={effort?.value}
      groupChangeNotice={switchNotice}
      // Only what can answer is listed, so this is the way to the rest.
      footer={(close) => <Link to={paths.settings} search={{ panel: 'providers' }} onClick={close}
        className="flex min-h-control items-center gap-2 rounded-control pe-2 text-ui text-muted no-underline hover:bg-raised hover:text-ink">
        <span aria-hidden="true" className="grid size-control shrink-0 place-items-center"><PlusIcon size={16} /></span>
        Add providers
      </Link>}
      settings={{
        showForSelection: adjustable,
        required(next) {
          const item = options.get(next)?.item;
          return Boolean(item?.preview) || availableSteps(item?.configuration ?? item?.previewConfiguration).length > 0;
        },
        render(next, { close, selected }) {
          const option = options.get(next);
          if (!option) return null;
          const { item, provider } = option;
          const preview = item.preview && isExternalAgent(provider)
            ? { provider, ...(scope && { scope }), ...(machineId && { machineId }), ...(item.modelId && { modelId: item.modelId }) } : undefined;
          return <ModelSettingsPanel title={item.label} agent={agentProviderNames[provider]} icon={providerIcon(provider)} configuration={item.configuration ?? item.previewConfiguration}
            recommendedEffort={item.recommendedEffort} settings={next === value ? settings : undefined}
            preview={preview} selected={selected} onConfigureChange={onConfigureChange} apply={(chosen, configuration) => {
              setAppliedSettings(configuration ? { model: next, configuration } : undefined);
              close();
              onValueChange(next, chosen);
            }} />;
        },
      }} />
  </div>;
}

type PreviewRequest = Omit<Actions['previewAgentModel']['args'], 'requestId'>;

/** Every setting of one model at once, with a single action that applies them. */
function ModelSettingsPanel({ title, agent, icon, configuration, recommendedEffort, settings, preview, selected: current, onConfigureChange, apply }: {
  title: string;
  agent: string;
  icon: ReactNode;
  configuration?: AgentModelConfiguration;
  recommendedEffort?: string;
  settings?: AgentModelSettings;
  preview?: PreviewRequest;
  selected: boolean;
  onConfigureChange(configuring: boolean): void;
  apply(settings?: AgentModelSettings, configuration?: AgentModelConfiguration): void;
}) {
  const { data: discovered, error: lookupError, isFetching, isPending, isSuccess, refetch } = useModelSettings(preview);
  const [chosen, setChosen] = useState<AgentModelSettings>(settings ?? {});
  const panel = useRef<HTMLDivElement>(null);
  const applyModel = useRef(apply);
  const models = discovered ?? configuration;
  const kinds = availableSteps(models);
  const error = preview && !isFetching ? lookupError?.message : undefined;
  const pending = Boolean(preview && isPending);
  // Only a model missing from the loaded list is looked up. Any other already has its settings.
  const waitingForOptions = pending && kinds.length === 0;
  const noSettings = Boolean(preview && isSuccess && kinds.length === 0);

  useLayoutEffect(() => { applyModel.current = apply; }, [apply]);
  useLayoutEffect(() => {
    if (current) return;
    onConfigureChange(true);
    return () => onConfigureChange(false);
  }, [current, onConfigureChange]);
  // A model that turns out to have nothing to configure applies as soon as it is chosen.
  useEffect(() => {
    if (noSettings && !current) applyModel.current();
  }, [noSettings, current]);
  // Choosing a model moves focus to its settings, then to the selected option once the options arrive.
  const ready = kinds.length > 0;
  useLayoutEffect(() => {
    const element = panel.current;
    if (current || !element) return;
    if (!ready) element.focus();
    else if (element === document.activeElement || !element.contains(document.activeElement)) {
      element.querySelector<HTMLElement>('input[type="range"]:not([aria-hidden="true"]), [role="radio"][aria-checked="true"]')?.focus();
    }
  }, [current, ready]);

  function use() {
    if (!models) return;
    const validChoice = (key: (typeof settingKeys)[number]) => {
      if (!kinds.includes(key)) return undefined;
      return models[key]?.options.find(({ id }) => id === chosen[key])?.id ?? models[key]?.current;
    };
    const effort = validChoice('effort');
    const contextLength = validChoice('contextLength');
    apply(
      effort || contextLength ? { ...(effort && { effort }), ...(contextLength && { contextLength }) } : undefined,
      models,
    );
  }

  if (noSettings) return null;

  return <div ref={panel} tabIndex={-1} role="group" aria-label="Model settings" aria-busy={pending || undefined}
    className="ui-focus-delegate flex min-h-full flex-col justify-between gap-4 p-3">
    <div className="grid min-w-0 gap-3 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-2 font-semibold">
        <span aria-hidden="true" className="grid shrink-0 place-items-center">{icon}</span>
        <span className="min-w-0 wrap-anywhere">{title}</span>
        <span className="font-normal text-subtle">{agent}</span>
      </div>
      {error && <Notice form="line">{error}</Notice>}
      {kinds.map((kind) => {
        const choices = models?.[kind];
        if (!choices) return null;
        const checked = choices.options.find(({ id }) => id === chosen[kind])?.id ?? choices.current;
        const items = [
          ...(!choices.current ? [{ value: providerDefault, label: 'Agent default' }] : []),
          ...choices.options.map(({ id, name }) => ({
            value: choicePrefix + id,
            label: name,
            detail: id === choices.current ? 'Current' : kind === 'effort' && id === recommendedEffort ? 'Recommended' : undefined,
          })),
        ];
        // Effort is a scale. A single level has nothing to slide between.
        const Control = kind === 'effort' && items.length > 1 ? PickerSlider : PickerChoices;
        return <div key={kind} className="grid min-w-0 gap-2">
          <span aria-hidden="true" className="text-muted">{kind === 'contextLength' ? 'Context' : settingLabels[kind]}</span>
          <Control label={settingLabels[kind]} value={checked ? choicePrefix + checked : providerDefault} items={items}
            onValueChange={(value) => {
              const id = value === providerDefault ? undefined : value.slice(choicePrefix.length);
              setChosen((previous) => ({ ...previous, [kind]: id }));
            }} />
        </div>;
      })}
      {!kinds.length && pending && <div aria-hidden="true" className="grid gap-2 motion-safe:animate-pulse">
        <span className="h-6 w-full rounded-control bg-selected" /><span className="h-6 w-2/3 rounded-control bg-selected" />
      </div>}
    </div>
    {error ? <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" onClick={() => apply()}>Use defaults</Button>
      <Button type="button" variant="secondary" onClick={() => { void refetch(); }}><RetryIcon size={16} />Retry</Button>
    </div> : <Button type="button" variant="primary" disabled={!ready || waitingForOptions} onClick={use}>Use model</Button>}
  </div>;
}
