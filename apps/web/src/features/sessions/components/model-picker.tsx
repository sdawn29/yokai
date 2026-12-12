import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { agentProvider, agentProviderNames, externalAgentProvider, isExternalAgent, nativeAgentProvider } from '@yokai/workbench-contract';
import type { AgentModelConfiguration, AgentModelSettings, AgentProvider, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, GhostIcon, PickerChoices, PickerSlider, TabbedPicker } from '@yokai/ui';
import type { Actions } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useModelSettings } from '../data/agent-queries';
import { groupCursorVariants } from '../data/cursor-model-variants';
import type { CursorVariant } from '../data/cursor-model-variants';
import type { AgentChoices } from '../data/model-choices';
import { AgentLogo } from './agent-logo';

const settingLabels = { effort: 'Effort', contextLength: 'Context length', variant: 'Variant' } as const;
const settingKeys = ['effort', 'contextLength'] as const;
const providerDefault = 'provider-default';
const choicePrefix = 'choice:';
const cursorEffortOrder = ['Default', 'None', 'Minimal', 'Low', 'Medium', 'High', 'Extra High', 'Max', 'Ultra'];

function availableSteps(models?: AgentModelConfiguration | null) {
  return settingKeys.filter((key) => (models?.[key]?.options.length ?? 0) > (key === 'effort' && models?.[key]?.current ? 1 : 0));
}

function providerIcon(provider: AgentProvider) {
  return provider === 'mock' ? <GhostIcon size={14} /> : <AgentLogo provider={provider} />;
}

export function ModelPicker({ agents, value, settings, scope, switchNotice, onValueChange, onConfigureChange, disabled }: {
  agents: readonly AgentChoices[];
  value: string;
  settings?: AgentModelSettings;
  scope?: WorkspaceScope;
  switchNotice?: string;
  onValueChange(value: string, settings?: AgentModelSettings): void;
  onConfigureChange(configuring: boolean): void;
  disabled?: boolean;
}) {
  const [appliedSettings, setAppliedSettings] = useState<{
    model: string; configuration: AgentModelConfiguration;
  }>();
  const cursor = groupCursorVariants(agents.find(({ provider }) => provider === 'cursor')?.items ?? []);
  const selectedFamily = [...cursor.families.values()].find(({ variants }) => variants.some((variant) => variant.value === value));
  const selectedVariant = selectedFamily?.variants.find((variant) => variant.value === value);
  const groups = agents.map(({ provider, items }) => ({
    id: provider,
    label: agentProviderNames[provider],
    icon: providerIcon(provider),
    items: provider === 'cursor'
      ? cursor.displayed.map((item) => ({ ...item, hasOptions: cursor.families.has(item.value) }))
      : items.map((item) => ({ ...item, hasOptions: availableSteps(item.configuration ?? item.previewConfiguration).length > 0 })),
  }));
  const options = new Map(agents.flatMap(({ provider, items }) => items.map((item) => [item.value, { provider, item }] as const)));
  const active = options.get(value);
  const confirmed = active?.item.configuration;
  const applied = appliedSettings?.model === value ? appliedSettings.configuration : undefined;
  const catalog = active?.item.previewConfiguration;
  const request = active?.item.preview && isExternalAgent(active.provider)
    ? { provider: active.provider, ...(scope && { scope }), ...(active.item.modelId && { modelId: active.item.modelId }) }
    : undefined;
  const needsOptions = !selectedVariant && !confirmed && settingKeys.some((key) =>
    settings?.[key] && !(applied?.[key] ?? catalog?.[key]));
  const { data: discovered } = useModelSettings(request, Boolean(request && needsOptions && !disabled));
  const selectionDetails = settingKeys.flatMap((key) => {
    const choices = confirmed?.[key] ?? (!confirmed ? discovered?.[key] ?? applied?.[key] ?? catalog?.[key] : undefined);
    const id = confirmed?.[key]?.current ?? settings?.[key] ?? (!selectedVariant ? choices?.current : undefined);
    const dimension = key === 'effort' ? 'effort' : 'context';
    const fallback = id?.replace(/^(\d+(?:\.\d+)?)([km])$/i, (_, count: string, unit: string) => count + unit.toUpperCase());
    const formatted = key === 'effort' && fallback ? fallback.charAt(0).toUpperCase() + fallback.slice(1) : fallback;
    const label = choices?.options.find((option) => option.id === id)?.name ?? formatted ?? selectedVariant?.[dimension];
    return label ? [{ key, label: settingLabels[key], value: label }] : [];
  });
  const effort = selectionDetails.find(({ key }) => key === 'effort');
  const adjustable = selectedFamily ? selectedFamily.variants.length > 1
    : availableSteps(confirmed ?? discovered ?? applied ?? catalog).length > 0;
  const providers = [...agentProvider.options.filter((provider) => provider !== 'mock'), 'mock' as const];
  const listed = providers.map((provider) => groups.find(({ id }) => id === provider)
    ?? { id: provider, label: agentProviderNames[provider], icon: providerIcon(provider), items: [] });

  return <div className="inline-flex min-w-0 max-w-full items-center">
    <TabbedPicker label="Model" groupLabel="Agents" searchLabel="Search agents or models"
      value={selectedFamily?.item.value ?? value} disabled={disabled}
      onValueChange={onValueChange} groups={listed} selectionDetails={selectionDetails} triggerDetail={effort?.value}
      groupChangeNotice={switchNotice}
      emptyGroup={(group, close) => {
        const external = externalAgentProvider.safeParse(group.id);
        return <div className="grid justify-items-start gap-2 px-2 py-2.5 text-ui">
          <p>{group.label} has no model yet.</p>
          <Link to={paths.settings} search={external.success ? { panel: 'external', provider: external.data }
            : { panel: 'local', provider: nativeAgentProvider.safeParse(group.id).data }}
            className="action-link" onClick={close}>Set up in Settings</Link>
        </div>;
      }}
      settings={{
        showForSelection: adjustable,
        required(next) {
          const item = options.get(next)?.item;
          return cursor.families.has(next) || Boolean(item?.preview) || availableSteps(item?.configuration).length > 0;
        },
        render(next, { close, selected }) {
          const family = cursor.families.get(next);
          if (family) return <ModelSettingsPanel variants={family.variants} variantValue={value} selected={selected}
            onConfigureChange={onConfigureChange} apply={(_, __, variantValue) => {
              if (!variantValue) return;
              close();
              onValueChange(variantValue);
            }} />;
          const option = options.get(next);
          if (!option) return null;
          const { item, provider } = option;
          const preview = item.preview && isExternalAgent(provider)
            ? { provider, ...(scope && { scope }), ...(item.modelId && { modelId: item.modelId }) } : undefined;
          return <ModelSettingsPanel configuration={item.configuration ?? item.previewConfiguration}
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
function ModelSettingsPanel({ configuration, recommendedEffort, settings, preview, variants, variantValue, selected: current, onConfigureChange, apply }: {
  configuration?: AgentModelConfiguration;
  recommendedEffort?: string;
  settings?: AgentModelSettings;
  preview?: PreviewRequest;
  variants?: readonly CursorVariant[];
  variantValue?: string;
  selected: boolean;
  onConfigureChange(configuring: boolean): void;
  apply(settings?: AgentModelSettings, configuration?: AgentModelConfiguration, variantValue?: string): void;
}) {
  const { data: discovered, error: lookupError, isFetching, isPending, isSuccess, refetch } = useModelSettings(preview);
  const initialVariant = variants?.find((variant) => variant.value === variantValue) ?? variants?.[0];
  const [chosen, setChosen] = useState<AgentModelSettings>(settings ?? {
    effort: initialVariant?.effort ?? (initialVariant && providerDefault),
    contextLength: initialVariant?.context ?? (initialVariant && providerDefault),
  });
  const [pickedVariant, setPickedVariant] = useState(variantValue);
  const panel = useRef<HTMLDivElement>(null);
  const applyModel = useRef(apply);
  const models = discovered ?? configuration;
  const effortVariants = variants?.filter((variant) => (variant.effort ?? providerDefault) === chosen.effort) ?? [];
  const contextVariant = effortVariants.find((variant) => (variant.context ?? providerDefault) === chosen.contextLength) ?? effortVariants[0];
  const compatible = effortVariants.filter((variant) => variant.context === contextVariant?.context);
  const variant = compatible.find((option) => option.value === pickedVariant) ?? compatible[0];
  const kinds: (keyof typeof settingLabels)[] = variants
    ? settingKeys.filter((key) => variants.some((option) => key === 'effort' ? option.effort : option.context))
    : availableSteps(models);
  if (compatible.length > 1) kinds.push('variant');
  const variantChoices = (values: (string | undefined)[], selectedName?: string) => ({
    options: [...new Set(values)].map((name) => ({ id: name ?? providerDefault, name: name ?? 'Default' })),
    current: selectedName ?? providerDefault,
  });
  const choicesFor = (kind: keyof typeof settingLabels) => {
    if (!variants) return kind === 'variant' ? undefined : models?.[kind];
    if (kind === 'effort') {
      const efforts = variantChoices(variants.map(({ effort }) => effort), chosen.effort);
      efforts.options.sort((a, b) => cursorEffortOrder.indexOf(a.name) - cursorEffortOrder.indexOf(b.name));
      return efforts;
    }
    if (kind === 'contextLength') return variantChoices(effortVariants.map(({ context }) => context), contextVariant?.context);
    return variant && { current: variant.value, options: compatible.map(({ value, label }) => ({ id: value, name: label })) };
  };
  const error = preview && !isFetching ? lookupError?.message : undefined;
  const pending = Boolean(preview && isPending);
  const canApplyPreview = Boolean(configuration?.effort?.current && configuration.contextLength?.current);
  const waitingForOptions = pending && !canApplyPreview;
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
    if (variants) {
      if (variant) apply(undefined, undefined, variant.value);
      return;
    }
    if (!models) return;
    const validChoice = (key: keyof AgentModelSettings) => {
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
    className="ui-focus-delegate rule-t flex flex-wrap items-end gap-x-3 gap-y-2 py-2 ps-3.5 pe-2">
    <div className="grid min-w-0 flex-1 basis-65 gap-1.5 text-xs">
      {error && <p role="alert" className="wrap-anywhere text-muted">{error}</p>}
      {kinds.map((kind) => {
        const choices = choicesFor(kind);
        if (!choices) return null;
        const picked = kind === 'variant' ? variant?.value : chosen[kind];
        const checked = choices.options.find(({ id }) => id === picked)?.id ?? choices.current;
        const items = [
          ...(!variants && !choices.current ? [{ value: providerDefault, label: 'Agent default' }] : []),
          ...choices.options.map(({ id, name }) => ({
            value: choicePrefix + id,
            label: name,
            detail: !variants && id === choices.current ? 'Current' : kind === 'effort' && id === recommendedEffort ? 'Recommended' : undefined,
          })),
        ];
        // Effort is a scale. A single level has nothing to slide between.
        const Control = kind === 'effort' && items.length > 1 ? PickerSlider : PickerChoices;
        return <div key={kind} className="flex min-w-0 items-start gap-2">
          <span aria-hidden="true" className="w-13 shrink-0 pt-1.5 text-muted">{kind === 'contextLength' ? 'Context' : settingLabels[kind]}</span>
          <div className="min-w-0 flex-1">
            <Control label={settingLabels[kind]} value={checked ? choicePrefix + checked : providerDefault} items={items}
              onValueChange={(value) => {
                const id = value === providerDefault ? undefined : value.slice(choicePrefix.length);
                if (kind === 'variant') setPickedVariant(id);
                else setChosen((previous) => ({ ...previous, [kind]: id }));
              }} />
          </div>
        </div>;
      })}
      {!kinds.length && pending && <div aria-hidden="true" className="flex gap-1 motion-safe:animate-pulse">
        <span className="h-6 w-16 rounded-control bg-selected" /><span className="h-6 w-16 rounded-control bg-selected" />
      </div>}
    </div>
    {error ? <div className="ms-auto flex flex-wrap justify-end gap-2">
      <Button type="button" onClick={() => apply()}>Use defaults</Button>
      <Button type="button" variant="secondary" onClick={() => { void refetch(); }}>Retry</Button>
    </div> : <Button type="button" variant="primary" className="ms-auto" disabled={!ready || waitingForOptions} onClick={use}>Use model</Button>}
  </div>;
}
