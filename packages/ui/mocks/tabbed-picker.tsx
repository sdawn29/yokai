// The model picker before the grouped list. Only older mocks draw it.
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import { Slider, SliderControl, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { CheckIcon, SearchIcon, SlidersIcon } from '../src/icons';
import { Keycaps } from '../src/keycaps/keycaps';
import { Tooltip } from '../src/tooltip/tooltip';
import { pickerFocus } from '../src/sheet';
import { Hinted } from '../src/tooltip/tooltip';

export interface PickerItem {
  value: string;
  label: string;
  detail?: string;
  keywords?: readonly string[];
  /** Marks a choice that asks for settings before it applies. */
  hasOptions?: boolean;
}

export interface PickerGroup {
  id: string;
  label: string;
  icon?: ReactNode;
  items: readonly PickerItem[];
}

/** A segmented single choice. */
export function PickerChoices({ label, value, items, onValueChange, disabled }: {
  label: string;
  value: string;
  items: readonly PickerItem[];
  onValueChange(value: string): void;
  disabled?: boolean;
}) {
  return <RadioGroup aria-label={label} value={value} disabled={disabled} onValueChange={(next) => { if (next) onValueChange(next); }}
    className="flex w-fit max-w-full flex-row flex-wrap gap-0.5 rounded-control bg-canvas p-0.5">
    {items.map((item) => <Radio key={item.value} value={item.value} aria-label={item.label} aria-description={item.detail}
      className="flex h-auto min-h-6 w-auto max-w-full cursor-pointer items-center justify-center appearance-none rounded-[calc(var(--radius-control)-0.125rem)] border-0 bg-transparent px-3 text-xs text-muted hover:text-ink aria-checked:bg-edge aria-checked:font-semibold aria-checked:text-ink data-disabled:cursor-default">
      <span className="break-words">{item.label}</span>
    </Radio>)}
  </RadioGroup>;
}

/** A single choice along an ordered scale, such as effort, drawn as one segment per level. Takes two or more items, lowest first. */
export function PickerSlider({ label, value, items, onValueChange, disabled }: {
  label: string;
  value: string;
  items: readonly PickerItem[];
  onValueChange(value: string): void;
  disabled?: boolean;
}) {
  const index = Math.max(0, items.findIndex((item) => item.value === value));
  const last = items.length - 1;
  return <div className="grid min-w-0 max-w-full gap-1">
    <Slider min={0} max={last} step={1} value={index} disabled={disabled} thumbAlignment="center"
      format={(position) => [items[position]?.label, items[position]?.detail].filter(Boolean).join(', ')}
      onValueChange={(next) => { const item = items[Number(next)]; if (item) onValueChange(item.value); }}
      className="m-0 w-full">
      {/* Padding by half a segment puts the thumb's travel over the segment centres. */}
      <SliderControl className="flex h-control w-full cursor-pointer touch-none items-center rounded-control has-focus-visible:ui-focus-ring data-disabled:cursor-default"
        style={{ paddingInline: 50 / items.length + '%' }}>
        <SliderTrack className="relative m-0 h-full w-full rounded-none border-0 bg-transparent">
          <span aria-hidden="true" className="absolute top-1/2 flex h-2 -translate-y-1/2 gap-1" style={{ insetInline: -50 / last + '%' }}>
            {items.map((item, position) => <span key={item.value}
              className={`flex-1 rounded-sm ${position === index ? 'bg-ink' : position < index ? 'bg-subtle' : 'bg-edge'}`} />)}
          </span>
          <SliderThumb aria-label={label} className="m-0 h-full w-1 border-0 bg-transparent p-0 shadow-none" />
        </SliderTrack>
      </SliderControl>
    </Slider>
    {/* The chosen level, named under the segments. Labels share one cell so a change of level never moves the layout. */}
    <span aria-hidden="true" className="grid text-xs font-semibold">
      {items.map((item, position) => <span key={item.value} className={`col-start-1 row-start-1 ${position === index ? '' : 'invisible'}`}>
        {item.label}{item.detail && <span className="font-normal text-subtle"> · {item.detail}</span>}
      </span>)}
    </span>
  </div>;
}

export function TabbedPicker({ hint, label, groupLabel, searchLabel, groups, value, onValueChange, disabled, triggerDetail, selectionDetails, groupChangeNotice, emptyGroup, footer, settings }: {
  label: string;
  /** Shown on hovering the trigger, with the key that opens it. */
  hint?: { text: string; shortcut?: string };
  groupLabel: string;
  searchLabel: string;
  groups: readonly PickerGroup[];
  value: string;
  onValueChange(value: string): void;
  disabled?: boolean;
  triggerDetail?: string;
  selectionDetails?: readonly { label: string; value: string }[];
  /** Shown while browsing a group other than the selected one. */
  groupChangeNotice?: string;
  emptyGroup?(group: PickerGroup, close: () => void): ReactNode;
  /** An action under everything else, such as one that adds to the groups. */
  footer?(close: () => void): ReactNode;
  settings?: {
    /** Whether choosing this value opens its settings instead of applying it. */
    required(value: string): boolean;
    /** Whether the selected value shows its settings as soon as the picker opens. */
    showForSelection?: boolean;
    render(value: string, state: { close(): void; selected: boolean }): ReactNode;
  };
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string>();
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string>();
  const [pointer, setPointer] = useState(false);
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (settled === value) return;
    const timer = window.setTimeout(() => setSettled(value), 150);
    return () => window.clearTimeout(timer);
  }, [settled, value]);
  const selectedGroup = groups.find((group) => group.items.some((item) => item.value === value));
  const selected = selectedGroup?.items.find((item) => item.value === value);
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
  const configuring = pending ?? (settings?.showForSelection ? value : undefined);
  const showSettings = Boolean(settings && configuring && results.some(({ item }) => item.value === configuring));
  const switching = !searching && Boolean(selectedGroup && activeGroup?.items.length && activeGroup.id !== selectedGroup.id);

  function changeOpen(next: boolean) {
    if (next) {
      setPending(undefined);
      setTab(undefined);
      setQuery('');
    }
    setOpen(next);
  }

  const close = () => changeOpen(false);

  return <Popover presentation="auto" open={open} onOpenChange={changeOpen}>
    {/* Beside the button, clear of Send right above it. */}
    <Hinted hint={hint} side="left"><PopoverTrigger type="button" aria-label={label}
      // The highlight ring is for keyboard use, so it follows how the picker was opened.
      onPointerDown={() => setPointer(true)} onKeyDown={() => setPointer(false)} aria-description={description} disabled={disabled || !activeGroup}
      className="ui-press ui-chip max-w-full text-ink enabled:hover:bg-raised data-open:bg-selected disabled:opacity-60">
      <span className="relative flex min-w-0">
        {(settled === value ? [value] : [settled, value]).map((choice) => {
          const leaving = choice !== value;
          const group = leaving ? groups.find((entry) => entry.items.some((item) => item.value === choice)) : selectedGroup;
          const item = leaving ? group?.items.find((entry) => entry.value === choice) : selected;
          if (leaving && !item) return null;
          return <span key={choice} aria-hidden={leaving} className="picker-choice flex min-w-0 items-center gap-2">
            {group?.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted">{group.icon}</span>}
            <span className="min-w-0 truncate">{item?.label ?? label}</span>
          </span>;
        })}
      </span>
      {triggerDetail && <span className="max-w-20 shrink-0 truncate font-normal text-subtle @max-md:hidden">{triggerDetail}</span>}
    </PopoverTrigger></Hinted>
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12} initialFocus={pickerFocus('#' + inputId)}
      className={`ui-overlay-surface ui-popup-motion ui-edge z-50 flex gap-0 h-[min(18.75rem,var(--available-height,18.75rem))] ${settings ? 'w-[40rem]' : 'w-[25rem]'} max-w-[min(var(--available-width,100vw),calc(100vw-1.5rem))] flex-row max-[40rem]:flex-col overflow-hidden rounded-overlay p-0 shadow-overlay data-[presentation=sheet]:h-[70dvh]`}>
      <PopoverTitle className="sr-only">{label}</PopoverTitle>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Command filter={false} query={query} onQueryChange={setQuery}
        className="group/picker flex min-h-28 w-full flex-1 flex-col border-0 bg-transparent" data-modality={pointer ? 'pointer' : 'keyboard'}
        onKeyDownCapture={() => setPointer(false)} onPointerDownCapture={() => setPointer(true)}>
        <div className="rule-b ui-focus-proxy flex h-9 shrink-0 items-center ps-2 pe-3">
          <span aria-hidden="true" className="grid size-control shrink-0 place-items-center text-subtle"><SearchIcon size={16} /></span>
          <CommandInput id={inputId} aria-label={searchLabel} placeholder={searchLabel} autoComplete="off"
            onKeyDown={(event) => { if (event.key === 'Enter' && results.length === 0) event.preventDefault(); }}
            className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" />
          <Keycaps keys="Esc" />
        </div>
        <Tabs orientation="vertical" value={activeGroup?.id ?? null} onValueChange={(next) => {
          if (!next) return;
          setTab(next);
          setPending(undefined);
          setQuery('');
        }} className="flex min-h-0 min-w-0 flex-1 flex-row gap-0">
          {/* A rail of agent logos. Search spans every group, so the rail steps aside while it is in use. */}
          <TabsList aria-label={groupLabel} className={`m-0 h-auto w-auto shrink-0 flex-col items-center justify-start gap-0.5 overflow-y-auto rounded-none border-0 border-e border-solid border-line bg-transparent p-2 ${searching ? 'hidden' : 'flex'}`}>
            {groups.map((group) => <Tooltip key={group.id} side="right" text={group.items.length ? group.label : group.label + ' · Off'}>
              <TabsTab value={group.id} type="button" aria-label={group.label}
                aria-description={group === selectedGroup ? 'Current agent' : group.items.length ? undefined : 'Not set up'}
                className="ui-control relative m-0 grid size-control shrink-0 place-items-center rounded-control border-0 p-0 text-ink hover:bg-raised aria-selected:bg-selected">
                <span aria-hidden="true" className={`grid size-4 place-items-center ${group.items.length ? '' : 'opacity-45'}`}>
                  {group.icon ?? <span className="text-xs font-semibold">{group.label.slice(0, 1)}</span>}
                </span>
                {group === selectedGroup && <span aria-hidden="true" data-current-agent="" className="absolute end-1 top-1 size-1.25 rounded-full ui-round bg-muted" />}
              </TabsTab>
            </Tooltip>)}
          </TabsList>
          {groups.map((group) => <TabsPanel key={group.id} value={group.id} className="m-0 min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-transparent p-2">
            {activeGroup?.id === group.id && <>
              {!searching && <p aria-hidden="true" className="m-0 px-2 py-1 text-caption font-semibold text-subtle">{group.label}</p>}
              {!searching && !group.items.length ? emptyGroup?.(group, close)
                : <CommandEmpty className="hidden px-2 py-2 text-xs text-muted data-empty:block">
                  No matches. Try another search.
                </CommandEmpty>}
              <CommandList aria-label={searching ? 'Search results' : group.label + ' options'} // The panel scrolls. The list's own overflow and scroll containment would trap the wheel.
                className="max-h-none overflow-visible overscroll-auto"
                onPointerMove={() => setPointer(true)}>
                {results.map(({ item, group: resultGroup }) => <CommandItem key={item.value} value={item.value} label={item.label}
                  aria-description={[searching && resultGroup.label, item.value === value && 'Current'].filter(Boolean).join(', ') || undefined}
                  className={`flex min-h-control min-w-0 cursor-pointer items-center gap-2 rounded-control px-2 text-ui hover:bg-raised data-highlighted:bg-raised group-data-[modality=keyboard]/picker:data-highlighted:ui-focus-ring ${showSettings && item.value === configuring ? 'bg-selected' : ''}`}
                  onSelect={() => {
                    if (settings?.required(item.value)) {
                      setTab(resultGroup.id);
                      setPending(item.value);
                    } else {
                      close();
                      onValueChange(item.value);
                    }
                  }}>
                  <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center">{item.value === value && <CheckIcon size={16} />}</span>
                  <span className="min-w-0 flex-1 wrap-anywhere">{item.label}
                    {item.detail && <small className="block text-xs text-subtle">{item.detail}</small>}
                  </span>
                  {searching && resultGroup.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted">{resultGroup.icon}</span>}
                  {searching ? <span aria-hidden="true" className="shrink-0 text-xs text-muted">{resultGroup.label}</span>
                    : item.hasOptions && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted"><SlidersIcon size={16} /></span>}
                </CommandItem>)}
              </CommandList>
            </>}
          </TabsPanel>)}
        </Tabs>
      </Command>
      {switching && groupChangeNotice && <p className="rule-t shrink-0 px-3 py-2 text-xs text-caution">{groupChangeNotice}</p>}
      {footer && <div className="rule-t shrink-0 p-2">{footer(close)}</div>}
      </div>
      {/* Settings sit beside the list, so choosing a model never moves it. */}
      {settings && <div key={configuring} className="min-h-0 w-60 shrink-0 overflow-y-auto overscroll-contain border-0 border-s border-solid border-line bg-sidebar max-[40rem]:max-h-1/2 max-[40rem]:w-auto max-[40rem]:border-s-0 max-[40rem]:border-t">
        {showSettings && configuring ? settings.render(configuring, { close, selected: configuring === value })
          : <p className="m-0 flex min-h-9 items-center px-3 py-2 text-xs text-muted">Choose a model to see its settings.</p>}
      </div>}
    </PopoverContent>
  </Popover>;
}
