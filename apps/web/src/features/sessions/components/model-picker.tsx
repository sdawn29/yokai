import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { agentProviderNames, isExternalAgent } from '@yokai/workbench-contract';
import type { AgentModelConfiguration, AgentModelSettings, AgentProvider, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, CheckIcon, ChevronLeftIcon, ChevronRightIcon, GhostIcon, PickerChoices, TabbedPicker, XIcon } from '@yokai/ui';
import type { Actions } from '@yokai/workbench-contract';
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

export function ModelPicker({ agents, value, settings, scope, onValueChange, onConfigureChange, disabled }: {
  agents: readonly AgentChoices[];
  value: string;
  settings?: AgentModelSettings;
  scope?: WorkspaceScope;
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
    items: provider === 'cursor' ? cursor.displayed : items,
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
    const other = dimension === 'effort' ? 'context' : 'effort';
    const variantValues = new Map<string, string | null>();
    for (const variant of selectedFamily?.variants ?? []) {
      if (!selectedVariant || variant[other] !== selectedVariant[other] || variant.modifiers !== selectedVariant.modifiers) continue;
      const name = variant[dimension] ?? 'Default';
      if (variant.value === value || !variantValues.has(name)) variantValues.set(name, variant.value);
      else if (variantValues.get(name) !== value) variantValues.set(name, null);
    }
    const items = selectedVariant
      ? [...variantValues].flatMap(([label, value]) => value ? [{ label, value }] : [])
      : choices ? [
        ...(!choices.current ? [{ label: 'Agent default', value: providerDefault }] : []),
        ...choices.options.map(({ id, name }) => ({ value: choicePrefix + id, label: name })),
      ] : [];
    const current = selectedVariant ? value : id ? choicePrefix + id : providerDefault;
    const fallback = id?.replace(/^(\d+(?:\.\d+)?)([km])$/i, (_, count: string, unit: string) => count + unit.toUpperCase());
    const formatted = key === 'effort' && fallback ? fallback.charAt(0).toUpperCase() + fallback.slice(1) : fallback;
    const label = choices?.options.find((option) => option.id === id)?.name ?? formatted ??
      selectedVariant?.[dimension] ?? (items.length > 1 ? 'Default' : undefined);
    if (!label) return [];
    return [{ key, label: settingLabels[key], value: label, items, current }];
  });

  function changeSetting(key: keyof AgentModelSettings, next: string) {
    if (selectedVariant) {
      onValueChange(next);
      return;
    }
    const updated = { ...settings };
    if (next === providerDefault) delete updated[key];
    else updated[key] = next.slice(choicePrefix.length);
    onValueChange(value, updated.effort || updated.contextLength ? updated : undefined);
  }

  const effort = selectionDetails.find(({ key }) => key === 'effort');
  const context = selectionDetails.find(({ key }) => key === 'contextLength');
  const adjustableEffort = effort && effort.items.length > 1 && effort.items.some(({ value }) => value === effort.current);
  const adjustableContext = context && context.items.length > 1 && context.items.some(({ value }) => value === context.current);
  const effortItems = selectedVariant && effort
    ? [...effort.items].sort((a, b) => cursorEffortOrder.indexOf(a.label) - cursorEffortOrder.indexOf(b.label))
    : effort?.items;

  return <div className={`inline-flex min-w-0 max-w-full items-center [&_img]:grayscale ${context ? 'rounded-full bg-action/65' : ''}`}>
    <TabbedPicker label="Model" listHeading="Choose a model" groupLabel="Agents" popupClassName="w-88"
      searchLabel="Search agents or models" value={selectedFamily?.item.value ?? value} disabled={disabled}
      onValueChange={onValueChange} groups={groups} selectionDetails={selectionDetails}
      settingsShortcut={context}
      triggerDetail={effort?.value}
      adjustment={adjustableEffort && effortItems ? {
        label: effort.label,
        items: effortItems,
        value: effort.current,
        onValueChange: (next) => changeSetting('effort', next),
      } : undefined}
      additionalSettings={context ? <div className="flex min-h-control min-w-0 flex-wrap items-center justify-between text-xs">
        <span className="px-2 text-muted">{context.label}</span>
        {adjustableContext
          ? <div className="min-w-24 flex-1">
            <PickerChoices compact label={context.label} value={context.current} items={context.items}
              onValueChange={(next) => changeSetting('contextLength', next)} disabled={disabled} />
          </div>
          : <span className="px-2 text-ink">{context.value}</span>}
      </div> : undefined}
      nextStep={{
      start(next) {
        const item = options.get(next)?.item;
        return cursor.families.has(next) || Boolean(item?.preview) || availableSteps(item?.configuration).length > 0;
      },
      render(next, back, close) {
        const family = cursor.families.get(next);
        if (family) return <ModelSettingSteps key={next} label={family.item.label} provider="cursor"
          variants={family.variants} variantValue={value} back={back} close={close} onConfigureChange={onConfigureChange}
          apply={(_, __, variantValue) => {
            if (!variantValue) return;
            close();
            onValueChange(variantValue);
          }} />;
        const option = options.get(next);
        if (!option) return <Button type="button" onClick={back}>Back to models</Button>;
        const { item, provider } = option;
        const preview = item.preview && isExternalAgent(provider)
          ? { provider, ...(scope && { scope }), ...(item.modelId && { modelId: item.modelId }) } : undefined;
        return <ModelSettingSteps key={next} label={item.label} provider={provider}
          configuration={item.configuration ?? item.previewConfiguration} recommendedEffort={item.recommendedEffort} settings={next === value ? settings : undefined}
          preview={preview} back={back} close={close} onConfigureChange={onConfigureChange} apply={(settings, configuration) => {
            setAppliedSettings(configuration ? { model: next, configuration } : undefined);
            close();
            onValueChange(next, settings);
          }} />;
      },
    }} />
  </div>;
}

type PreviewRequest = Omit<Actions['previewAgentModel']['args'], 'requestId'>;

function ModelSettingSteps({ label, provider, configuration, recommendedEffort, settings, preview, variants, variantValue, back, close, onConfigureChange, apply }: {
  label: string;
  provider: AgentProvider;
  configuration?: AgentModelConfiguration;
  recommendedEffort?: string;
  settings?: AgentModelSettings;
  preview?: PreviewRequest;
  variants?: readonly CursorVariant[];
  variantValue?: string;
  back(): void;
  close(): void;
  onConfigureChange(configuring: boolean): void;
  apply(settings?: AgentModelSettings, configuration?: AgentModelConfiguration, variantValue?: string): void;
}) {
  const { data: discovered, error: lookupError, isFetching, isPending, isSuccess, refetch } = useModelSettings(preview);
  const [step, setStep] = useState(0);
  const initialVariant = variants?.find((variant) => variant.value === variantValue) ?? variants?.[0];
  const [selected, setSelected] = useState<AgentModelSettings>(settings ?? {
    effort: initialVariant?.effort ?? (initialVariant && providerDefault),
    contextLength: initialVariant?.context ?? (initialVariant && providerDefault),
  });
  const [pickedVariant, setPickedVariant] = useState(variantValue);
  const heading = useRef<HTMLHeadingElement>(null);
  const applyModel = useRef(apply);
  const models = discovered ?? configuration;
  const effortVariants = variants?.filter((variant) => (variant.effort ?? providerDefault) === selected.effort) ?? [];
  const contextVariant = effortVariants.find((variant) => (variant.context ?? providerDefault) === selected.contextLength) ?? effortVariants[0];
  const compatible = effortVariants.filter((variant) => variant.context === contextVariant?.context);
  const variant = compatible.find((option) => option.value === pickedVariant) ?? compatible[0];
  const steps: (keyof typeof settingLabels)[] = variants
    ? settingKeys.filter((key) => variants.some((option) => key === 'effort' ? option.effort : option.context))
    : availableSteps(models);
  if (compatible.length > 1) steps.push('variant');
  const kind = steps[step];
  const previousStep = steps[step - 1];
  const variantChoices = (values: (string | undefined)[], current?: string) => ({
    options: [...new Set(values)].map((name) => ({ id: name ?? providerDefault, name: name ?? 'Default' })),
    current: current ?? providerDefault,
  });
  const choices = !variants
    ? kind && kind !== 'variant' && models?.[kind]
    : kind === 'effort' ? variantChoices(variants.map(({ effort }) => effort), selected.effort)
      : kind === 'contextLength' ? variantChoices(effortVariants.map(({ context }) => context), contextVariant?.context)
        : kind === 'variant' && variant ? {
          current: variant.value,
          options: compatible.map(({ value, label }) => ({ id: value, name: label })),
        } : undefined;
  const selectedChoice = kind === 'variant' ? variant?.value : kind && selected[kind];
  const selectedId = choices ? choices.options.find(({ id }) => id === selectedChoice)?.id ?? choices.current : undefined;
  const error = preview && !isFetching ? lookupError?.message : undefined;
  const pending = Boolean(preview && isPending);
  const lastStep = step === steps.length - 1;
  const canApplyPreview = Boolean(configuration?.effort?.current && configuration.contextLength?.current);
  const waitingForOptions = pending && lastStep && !canApplyPreview;
  const canApply = lastStep && !waitingForOptions;
  const title = kind ? settingLabels[kind] : error ? 'Model settings unavailable' : 'Model options';

  useLayoutEffect(() => { applyModel.current = apply; }, [apply]);
  useLayoutEffect(() => {
    onConfigureChange(true);
    return () => onConfigureChange(false);
  }, [onConfigureChange]);

  const noSettings = Boolean(preview && isSuccess && steps.length === 0);
  useEffect(() => {
    if (noSettings) applyModel.current();
  }, [noSettings]);

  useLayoutEffect(() => { heading.current?.focus(); }, [title]);

  function continueSelection() {
    if (!lastStep) {
      setStep(step + 1);
      return;
    }
    if (variants) {
      if (variant) apply(undefined, undefined, variant.value);
      return;
    }
    if (!models) return;
    const validChoice = (key: keyof AgentModelSettings) => {
      const choices = models[key];
      if (!steps.includes(key)) return undefined;
      return choices?.options.find(({ id }) => id === selected[key])?.id ?? choices?.current;
    };
    const effort = validChoice('effort');
    const contextLength = validChoice('contextLength');
    apply(
      effort || contextLength ? { ...(effort && { effort }), ...(contextLength && { contextLength }) } : undefined,
      models,
    );
  }

  return <div className="min-w-0">
    <div className="rule-b">
      <div className="flex min-h-8 min-w-0 items-center gap-2 px-2">
        <span className="grid shrink-0 place-items-center text-muted" aria-hidden="true">{providerIcon(provider)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-5 text-ink" title={label}>{label}</p>
        </div>
        <Button type="button" aria-label="Close model picker" className="shrink-0 text-muted" onClick={close}>
          <XIcon size={15} aria-hidden="true" />
        </Button>
      </div>
      <ol aria-label="Model setup" className="rule-t flex flex-wrap items-center">
        {(['Model', ...steps.map((key) => settingLabels[key])]).map((name, index) => {
          const active = index === step + 1;
          const complete = index <= step;
          return <li key={name} aria-current={active ? 'step' : undefined}
            className={`flex min-h-6 items-center gap-1 rounded-control px-2 text-xs ${active ? 'bg-selected font-semibold text-ink' : 'text-muted'}`}>
            {complete && <CheckIcon size={11} />}
            {name}
          </li>;
        })}
      </ol>
    </div>
    <div aria-busy={pending || undefined}>
      <h3 ref={heading} tabIndex={-1} className={kind || error ? 'ui-focus-delegate flex min-h-control items-center px-2 text-sm font-medium text-ink' : 'sr-only'}>{title}</h3>
      {error && <p role="alert" className="px-2 text-xs wrap-anywhere text-muted">{error}</p>}
      {kind && choices ? <div className="max-h-48 overflow-y-auto overscroll-contain">
        <PickerChoices label={title} value={selectedId ? choicePrefix + selectedId : providerDefault}
          items={[
            ...(!variants && !choices.current ? [{ value: providerDefault, label: 'Agent default' }] : []),
            ...choices.options.map(({ id, name }) => ({
              value: choicePrefix + id,
              label: name,
              detail: !variants && id === choices.current ? 'Current' : kind === 'effort' && id === recommendedEffort ? 'Recommended' : undefined,
            })),
          ]}
          onValueChange={(value) => {
            const id = value === providerDefault ? undefined : value.slice(choicePrefix.length);
            if (kind === 'variant') setPickedVariant(id);
            else setSelected((previous) => ({ ...previous, [kind]: id }));
          }} />
      </div> : pending && <div aria-hidden="true" className="grid motion-safe:animate-pulse">
        <div className="flex h-control items-center gap-2 px-2"><span className="size-3.5 rounded-full bg-selected" /><span className="h-2.5 w-24 rounded bg-selected" /></div>
        <div className="flex h-control items-center gap-2 px-2"><span className="size-3.5 rounded-full bg-selected" /><span className="h-2.5 w-16 rounded bg-selected" /></div>
      </div>}
    </div>
    <div className="rule-t mt-0.5 flex flex-wrap items-center justify-between pt-0.5">
      <Button type="button" aria-label={previousStep ? `Back to ${settingLabels[previousStep].toLowerCase()}` : 'Back to models'} onClick={() => {
        if (step) setStep(step - 1);
        else back();
      }} className="min-w-16 gap-1.5 px-2 py-0">
        <ChevronLeftIcon size={14} className="shrink-0 text-muted" aria-hidden="true" />
        <span>Back</span>
      </Button>
      {error ? <div className="flex flex-wrap justify-end gap-1">
        <Button type="button" onClick={() => apply()}>Use defaults</Button>
        <Button type="button" variant="secondary" onClick={() => { void refetch(); }}>Retry</Button>
      </div> : <Button type="button" variant="primary" className="min-w-16 px-2 py-0" disabled={!choices || waitingForOptions} onClick={continueSelection}>
        <span>{canApply ? 'Apply' : 'Continue'}</span>
        {!canApply && <ChevronRightIcon size={13} aria-hidden="true" />}
      </Button>}
    </div>
  </div>;
}
