import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Button } from '../button/button';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon } from '../icons';

export interface PickerItem {
  value: string;
  label: string;
  detail?: string;
  keywords?: readonly string[];
}

export interface PickerGroup {
  id: string;
  label: string;
  icon?: ReactNode;
  items: readonly PickerItem[];
}

export function PickerChoices({ label, value, items, onValueChange, compact, disabled }: {
  label: string;
  value: string;
  items: readonly PickerItem[];
  onValueChange(value: string): void;
  compact?: boolean;
  disabled?: boolean;
}) {
  return <RadioGroup aria-label={label} value={value} disabled={disabled} onValueChange={(next) => { if (next) onValueChange(next); }}
    className={compact ? 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,3.75rem),1fr))] gap-0.5' : 'grid gap-0.5'}>
    {items.map((item) => <Radio key={item.value} value={item.value} aria-label={item.label} aria-description={item.detail}
      className={compact
        ? 'group flex h-auto min-h-control w-full min-w-0 cursor-pointer items-center appearance-none rounded-control border-0 bg-transparent px-2 text-center text-xs text-muted hover:bg-raised aria-checked:bg-selected aria-checked:font-semibold aria-checked:text-ink data-disabled:cursor-default'
        : 'group flex min-h-control w-full min-w-0 cursor-pointer items-center gap-2 appearance-none rounded-control border-0 bg-transparent px-2 text-start text-[13px] text-ink hover:bg-raised aria-checked:bg-selected'}>
      {!compact && <span className="grid size-3.5 shrink-0 place-items-center rounded-full border border-muted group-data-checked:border-ink"
        aria-hidden="true"><CheckIcon size={11} className="hidden group-data-checked:block" /></span>}
      <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
      {item.detail && <span aria-hidden="true" className="shrink-0 text-xs text-muted">{item.detail}</span>}
    </Radio>)}
  </RadioGroup>;
}

interface PickerAdjustment {
  label: string;
  items: readonly PickerItem[];
  value: string;
  onValueChange(value: string): void;
}

function PickerSummary({ item, group, detail, adjustment, additionalSettings, settingsRef, browseId, browse, disabled }: {
  item: PickerItem;
  group: PickerGroup;
  detail?: string;
  adjustment?: PickerAdjustment;
  additionalSettings?: ReactNode;
  settingsRef: Ref<HTMLDivElement>;
  browseId: string;
  browse(): void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<number>();
  const index = adjustment?.items.findIndex(({ value }) => value === adjustment.value) ?? 0;
  const format = (position: number) => adjustment?.items[position]?.label ?? '';

  return <div className="grid min-w-0 gap-0.5">
    <Button id={browseId} type="button" aria-label="Browse models" onClick={browse} disabled={disabled}
      className="w-full min-w-0 justify-start gap-2 px-2 py-0">
      {group.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted">{group.icon}</span>}
      <span className="min-w-0 flex-1 truncate text-start" title={item.label}>{item.label}
        {!adjustment && detail && <span className="ms-1.5 font-normal text-muted">{detail}</span>}
      </span>
      <span aria-hidden="true" className="shrink-0 text-xs text-muted max-[360px]:sr-only">Change</span>
      <ChevronRightIcon size={14} className="shrink-0 text-muted" />
    </Button>
    {adjustment && <Slider aria-label={adjustment.label} className="rule-t grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 text-xs" value={draft ?? index} min={0} max={adjustment.items.length - 1}
      format={format} readOnly={disabled}
      onValueChange={(next) => { if (typeof next === 'number') setDraft(next); }}
      onValueCommit={(next) => {
        setDraft(undefined);
        const item = typeof next === 'number' && adjustment.items[next];
        if (item && item.value !== adjustment.value) adjustment.onValueChange(item.value);
      }}>
      <span className="text-muted">{adjustment.label}</span>
      <SliderControl className="h-control min-w-0 cursor-pointer px-2">
        <SliderTrack className="h-1 rounded-full bg-action-hover">
          <SliderIndicator className="rounded-full bg-subtle" />
          <div className="pointer-events-none absolute inset-y-0 -inset-x-0.5 flex items-center justify-between" aria-hidden="true">
            {adjustment.items.map(({ value }) => <span key={value} className="size-1 rounded-full bg-ink/65" />)}
          </div>
          <SliderThumb aria-label={adjustment.label}
            className="size-3 cursor-grab rounded-full border-0 bg-ink data-dragging:cursor-grabbing has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink" />
        </SliderTrack>
      </SliderControl>
      <span className="max-w-24 wrap-anywhere text-end text-ink">{format(draft ?? index)}</span>
    </Slider>}
    {additionalSettings && <div ref={settingsRef} tabIndex={-1} className="rule-t">{additionalSettings}</div>}
  </div>;
}

export function TabbedPicker({ label, groupLabel, searchLabel, groups, value, onValueChange, disabled, nextStep, listHeading, selectionDetails, popupClassName, triggerDetail, adjustment, additionalSettings, settingsShortcut }: {
  label: string;
  groupLabel: string;
  searchLabel: string;
  groups: readonly PickerGroup[];
  value: string;
  onValueChange(value: string): void;
  disabled?: boolean;
  listHeading?: string;
  popupClassName?: string;
  triggerDetail?: string;
  adjustment?: PickerAdjustment;
  additionalSettings?: ReactNode;
  settingsShortcut?: { label: string; value: string };
  selectionDetails?: readonly { label: string; value: string }[];
  nextStep?: {
    start(value: string): boolean;
    render(value: string, back: () => void, close: () => void): ReactNode;
  };
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const browseId = inputId + '-browse';
  const input = useRef<HTMLInputElement>(null);
  const settings = useRef<HTMLDivElement>(null);
  const settingsFocus = useCallback(() =>
    settings.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]:not(:disabled)') ?? settings.current, []);
  const [open, setOpen] = useState(false);
  const [fromSettings, setFromSettings] = useState(false);
  const focusOnTakeover = useRef(false);
  const [stepValue, setStepValue] = useState<string>();
  const [browsing, setBrowsing] = useState(false);
  const returnToSearch = useRef(false);
  const returnToSummary = useRef(false);
  const back = useCallback(() => {
    returnToSearch.current = true;
    setStepValue(undefined);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  useLayoutEffect(() => {
    if (!stepValue && returnToSearch.current) {
      returnToSearch.current = false;
      input.current?.focus();
    }
    if (!browsing && returnToSummary.current) {
      returnToSummary.current = false;
      document.getElementById(browseId)?.focus();
    }
  }, [stepValue, browsing, browseId]);
  const [tab, setTab] = useState<string>();
  const [query, setQuery] = useState('');
  const [pointer, setPointer] = useState(false);
  const selectedGroup = groups.find((group) => group.items.some((item) => item.value === value));
  const selected = selectedGroup?.items.find((item) => item.value === value);
  const hasQuickSettings = Boolean(adjustment || additionalSettings);
  const quickView = Boolean(selected && hasQuickSettings && !browsing);
  useLayoutEffect(() => {
    if (!open || !quickView || !focusOnTakeover.current) return;
    focusOnTakeover.current = false;
    settingsFocus()?.focus();
  }, [open, fromSettings, quickView, settingsFocus]);
  const details = selected ? selectionDetails ?? [] : [];
  const description = selected && [selected.label, ...details.map(({ label, value }) => `${label} ${value}`)].join(', ');
  const activeGroup = groups.find((group) => group.id === tab) ?? selectedGroup ?? groups[0];
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const results = (searching ? groups : activeGroup ? [activeGroup] : []).flatMap((group) => group.items
    .filter((item) => {
      const searchable = [group.label, item.label, item.detail, ...(item.keywords ?? [])].join(' ').toLowerCase();
      return terms.every((term) => searchable.includes(term));
    })
    .map((item) => ({ item, group })));

  function changeOpen(next: boolean) {
    if (next) {
      setStepValue(undefined);
      setBrowsing(false);
      setTab(undefined);
      setQuery('');
      setPointer(false);
    }
    setOpen(next);
  }

  return <Popover open={open} onOpenChange={changeOpen} onPayloadChange={(payload) => {
    setFromSettings(payload === 'settings');
    if (open) {
      focusOnTakeover.current = payload === 'settings';
      changeOpen(true);
    }
  }}>
    <PopoverTrigger type="button" payload="model" aria-label={label} aria-description={description} disabled={disabled || !activeGroup}
      className={`ui-control inline-flex h-control max-w-60 min-w-0 items-center justify-start gap-2 rounded-full border-0 px-2.5 text-xs font-medium text-ink enabled:hover:bg-action data-open:bg-action disabled:opacity-60 ${settingsShortcut ? 'bg-transparent' : 'bg-action/65'}`}>
      {selectedGroup?.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted">{selectedGroup.icon}</span>}
      <span className="min-w-0 truncate" title={selected?.label}>{selected?.label ?? label}</span>
      {triggerDetail && <span className="max-w-20 shrink-0 truncate text-[11px] leading-4 text-muted">{triggerDetail}</span>}
    </PopoverTrigger>
    {settingsShortcut && <PopoverTrigger type="button" payload="settings" aria-label={settingsShortcut.label}
      aria-description={settingsShortcut.value} disabled={disabled || !activeGroup}
      className="ui-control inline-flex h-control shrink-0 items-center rounded-full border-0 bg-transparent px-2.5 text-xs text-muted enabled:hover:bg-action enabled:hover:text-ink data-open:bg-action data-open:text-ink disabled:opacity-60">
      <span className="max-w-20 truncate">{settingsShortcut.value}</span>
    </PopoverTrigger>}
    <PopoverContent side="top" align="end" sideOffset={6} collisionPadding={12}
      initialFocus={quickView && fromSettings ? settingsFocus : '#' + (quickView ? browseId : inputId)}
      className={`ui-overlay-surface z-50 block ${quickView ? 'w-68' : popupClassName ?? 'w-84'} max-w-[min(var(--available-width,100vw),calc(100vw-1.5rem))] max-h-[var(--available-height,24rem)] overflow-auto overscroll-contain rounded-surface border border-white/12 bg-panel/65 p-1.5 shadow-overlay [--picker-height:var(--available-height,24rem)]`}>
      <PopoverTitle className="sr-only">{label}</PopoverTitle>
      {quickView && selected && selectedGroup ? <PickerSummary item={selected} group={selectedGroup} detail={triggerDetail} adjustment={adjustment}
        additionalSettings={additionalSettings} settingsRef={settings} browseId={browseId} disabled={disabled}
        browse={() => { returnToSearch.current = true; setFromSettings(false); setBrowsing(true); }} />
        : stepValue && nextStep ? open && nextStep.render(stepValue, back, close) : <>
        {(listHeading || hasQuickSettings) && <div className="flex min-h-8 items-center gap-1 px-2">
          {hasQuickSettings && <Button type="button" aria-label="Back to model settings" className="shrink-0 text-muted"
            onClick={() => { returnToSummary.current = true; setBrowsing(false); }}>
            <ChevronLeftIcon size={14} />
          </Button>}
          {listHeading && <h2 className="text-sm font-semibold text-ink">{listHeading}</h2>}
        </div>}
        <Command filter={false} query={query} onQueryChange={setQuery}
          className="group/picker w-full border-0 bg-transparent" data-modality={pointer ? 'pointer' : 'keyboard'}
          onKeyDownCapture={() => setPointer(false)}>
          <div className="ui-inset ui-focus-proxy my-0.5 flex items-center gap-2 px-2">
            <SearchIcon size={15} className="shrink-0 text-muted" aria-hidden="true" />
            <CommandInput ref={input} id={inputId} aria-label={searchLabel} placeholder={searchLabel + '…'} autoComplete="off"
              onKeyDown={(event) => { if (event.key === 'Enter' && results.length === 0) event.preventDefault(); }}
              className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-ink placeholder:text-muted" />
          </div>
          <Tabs value={activeGroup?.id ?? null} onValueChange={(next) => {
            if (!next) return;
            setTab(next);
            setQuery('');
            setPointer(false);
          }} className="min-w-0">
            <TabsList aria-label={groupLabel} className="rule-b flex flex-wrap gap-0.5 border-x-0 border-t-0 pb-0.5">
              {groups.map((group) => <TabsTab key={group.id} value={group.id} type="button"
                className="ui-control m-0 inline-flex min-h-control min-w-0 items-center gap-1.5 rounded-control border-0 px-2 text-xs font-medium text-muted hover:bg-raised hover:text-ink aria-selected:bg-selected aria-selected:text-ink">
                {group.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center">{group.icon}</span>}
                {group.label}
              </TabsTab>)}
            </TabsList>
            {groups.map((group) => <TabsPanel key={group.id} value={group.id} className="min-w-0 bg-transparent p-0">
              {activeGroup?.id === group.id && <>
                <CommandEmpty className="hidden px-2 py-1 text-xs text-muted data-empty:block">
                  {searching ? 'No matches. Try another search.' : 'No options available.'}
                </CommandEmpty>
                <CommandList aria-label={searching ? 'Search results' : group.label + ' options'}
                  className="mt-0.5 max-h-[min(19rem,max(4rem,calc(var(--picker-height)_-_6rem)))] overflow-y-auto overscroll-contain"
                  onPointerMove={() => setPointer(true)}>
                  {results.map(({ item, group: resultGroup }) => <CommandItem key={item.value} value={item.value} label={item.label}
                    className="flex min-h-control min-w-0 cursor-pointer items-center gap-2 rounded-control px-2 text-[13px] leading-4 hover:bg-raised data-highlighted:bg-selected group-data-[modality=keyboard]/picker:data-highlighted:ui-focus-fill"
                    onSelect={() => {
                      if (nextStep?.start(item.value)) {
                        setTab(resultGroup.id);
                        setStepValue(item.value);
                      } else {
                        close();
                        onValueChange(item.value);
                      }
                    }}>
                    {searching && resultGroup.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted">{resultGroup.icon}</span>}
                    <span className="min-w-0 flex-1 wrap-anywhere font-medium">{item.label}
                      {(searching || item.detail) && <small className="mt-0.5 block text-[11px] leading-4 font-normal text-muted">
                        {searching && resultGroup.label}{searching && item.detail && ' · '}{item.detail}
                      </small>}
                    </span>
                    {item.value === value
                      ? <span className="flex shrink-0 items-center gap-1 text-[11px] leading-none text-muted"><CheckIcon size={12} /><span>Current</span></span>
                      : nextStep?.start(item.value) && <ChevronRightIcon size={13} className="shrink-0 text-muted" />}
                  </CommandItem>)}
                </CommandList>
              </>}
            </TabsPanel>)}
          </Tabs>
        </Command>
      </>}
    </PopoverContent>
  </Popover>;
}
