import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { CheckIcon, SearchIcon } from '../icons';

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

export function TabbedPicker({ label, groupLabel, searchLabel, groups, value, onValueChange, disabled }: {
  label: string;
  groupLabel: string;
  searchLabel: string;
  groups: readonly PickerGroup[];
  value: string;
  onValueChange(value: string): void;
  disabled?: boolean;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string>();
  const [query, setQuery] = useState('');
  const [pointer, setPointer] = useState(false);
  const selectedGroup = groups.find((group) => group.items.some((item) => item.value === value));
  const selected = selectedGroup?.items.find((item) => item.value === value);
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
      setTab(undefined);
      setQuery('');
      setPointer(false);
    }
    setOpen(next);
  }

  return <Popover open={open} onOpenChange={changeOpen}>
    <PopoverTrigger type="button" aria-label={label} aria-description={selected?.label} disabled={disabled || !activeGroup}
      className="ui-control inline-flex h-control min-w-0 max-w-48 items-center justify-start gap-1.5 rounded-full border-0 bg-selected px-2.5 text-xs font-medium text-ink enabled:hover:bg-action data-open:bg-action disabled:opacity-60">
      {selectedGroup?.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center">{selectedGroup.icon}</span>}
      <span className="min-w-0 truncate">{selected?.label ?? label}</span>
    </PopoverTrigger>
    <PopoverContent side="top" align="end" sideOffset={6} collisionPadding={12}
      initialFocus={'#' + inputId}
      className="ui-edge ui-squircle z-50 block w-84 max-w-[min(var(--available-width,100vw),calc(100vw-1.5rem))] max-h-[var(--available-height,24rem)] overflow-auto overscroll-contain rounded-overlay bg-panel p-0 text-ink shadow-[0_12px_30px_#0009] [--picker-height:var(--available-height,24rem)]">
      <PopoverTitle className="sr-only">{label}</PopoverTitle>
      <Tabs value={activeGroup?.id ?? null} onValueChange={(next) => {
        if (!next) return;
        setTab(next);
        setQuery('');
        setPointer(false);
      }} className="min-w-0">
        <TabsList aria-label={groupLabel} className="rule-b flex flex-wrap gap-0.5 border-x-0 border-t-0 px-2 pt-2 pb-1.5">
          {groups.map((group) => <TabsTab key={group.id} value={group.id} type="button"
            className="ui-control m-0 inline-flex h-control items-center gap-1.5 rounded-control border-0 px-2.5 text-xs font-medium text-muted hover:bg-raised hover:text-ink aria-selected:bg-selected aria-selected:text-ink">
            {group.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center">{group.icon}</span>}
            {group.label}
          </TabsTab>)}
        </TabsList>
        {groups.map((group) => <TabsPanel key={group.id} value={group.id} className="min-w-0 bg-transparent p-0">
          {activeGroup?.id === group.id && <Command filter={false} query={query} onQueryChange={setQuery}
            className="group/picker w-full border-0 bg-transparent" data-modality={pointer ? 'pointer' : 'keyboard'}
            onKeyDownCapture={() => setPointer(false)}>
            <div className="ui-inset m-2 flex items-center gap-2 px-2.5 focus-within:ring-1 focus-within:ring-focus">
              <SearchIcon size={15} className="shrink-0 text-muted" aria-hidden="true" />
              <CommandInput id={inputId} aria-label={searchLabel} placeholder={searchLabel + '…'} autoComplete="off"
                onKeyDown={(event) => { if (event.key === 'Enter' && results.length === 0) event.preventDefault(); }}
                className="h-8 min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-ink placeholder:text-muted focus:outline-none" />
            </div>
            <CommandEmpty className="hidden px-3 py-2 pb-3.5 text-xs text-muted data-empty:block">
              {searching ? 'No matches. Try another search.' : 'No options available.'}
            </CommandEmpty>
            <CommandList aria-label={searching ? 'Search results' : group.label + ' options'}
              className="max-h-[min(19rem,max(4rem,calc(var(--picker-height)_-_6rem)))] overflow-y-auto overscroll-contain px-2 pb-2 empty:p-0"
              onPointerMove={() => setPointer(true)}>
              {results.map(({ item, group: resultGroup }) => <CommandItem key={item.value} value={item.value} label={item.label}
                className="flex min-h-control min-w-0 cursor-pointer items-center gap-2 rounded-control px-2.5 py-1.5 text-[13px] leading-4 outline-focus -outline-offset-1 hover:bg-raised data-highlighted:bg-selected group-data-[modality=keyboard]/picker:data-highlighted:outline"
                onSelect={() => { setOpen(false); onValueChange(item.value); }}>
                <span className="min-w-0 flex-1 wrap-anywhere">{item.label}
                  {item.detail && <small className="mt-0.5 block font-mono text-[10px] leading-3 text-muted">{item.detail}</small>}
                </span>
                {searching && groups.length > 1 && <span className="shrink-0 text-xs text-muted">{resultGroup.label}</span>}
                <span className="grid size-3.5 shrink-0 place-items-center">
                  {item.value === value && <><CheckIcon size={13} aria-hidden="true" /><span className="sr-only">Current selection</span></>}
                </span>
              </CommandItem>)}
            </CommandList>
          </Command>}
        </TabsPanel>)}
      </Tabs>
    </PopoverContent>
  </Popover>;
}
