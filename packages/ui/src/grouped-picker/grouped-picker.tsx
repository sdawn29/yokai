import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Command, CommandEmpty, CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@ui-sdk/react/menu';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { ChevronRightIcon, SearchIcon } from '../icons';
import { iconColumn, menuSurface, rowClass, Tick } from '../menu/menu';
import { pickerFocus } from '../sheet';
import { Hinted } from '../tooltip/tooltip';

export interface PickerItem {
  value: string;
  label: string;
  detail?: string;
  keywords?: readonly string[];
  /** Names the trigger while it is the value, and has no row to choose. */
  hidden?: boolean;
}

export interface PickerGroup {
  id: string;
  label: string;
  icon?: ReactNode;
  items: readonly PickerItem[];
}

/** A setting of the chosen item. Its row names the value in use and opens the rest. */
export interface PickerSetting {
  id: string;
  label: string;
  icon: ReactNode;
  /** Absent when it is not known. */
  value?: string;
  options: readonly { value: string; label: string }[];
  onChange(value: string): void;
}

const row = `${rowClass} w-full min-w-0 border-0 bg-transparent text-start font-normal text-ink`;

/** The groups under one scroll, opened with the chosen row in view. */
function Groups({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chosen = box.current?.querySelector('[data-chosen]');
    // Two rows above it say that the list goes on.
    if (box.current && chosen) box.current.scrollTop += chosen.getBoundingClientRect().top - box.current.getBoundingClientRect().top - 2 * chosen.clientHeight;
  }, []);
  return <div ref={box} className="ui-scroll-fade-y min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">{children}</div>;
}

function SettingRow({ setting: { label, icon, value, options, onChange }, disabled }: { setting: PickerSetting; disabled?: boolean }) {
  const chosen = options.find((option) => option.value === value)?.label;
  return <Menu presentation="auto">
    <MenuTrigger type="button" aria-label={label} aria-description={chosen} disabled={disabled} className={`${row} hover:bg-selected data-open:bg-selected`}>
      <span aria-hidden="true" className={`${iconColumn} text-subtle`}>{icon}</span>
      <span className="min-w-0 flex-1">{label}</span>
      <span className="text-xs text-muted">{chosen}</span>
      <ChevronRightIcon aria-hidden="true" size={16} className="shrink-0 text-subtle" />
    </MenuTrigger>
    <MenuContent side="right" align="end" sideOffset={8} collisionPadding={12} className={`${menuSurface} min-w-40 max-w-72 p-1`}>
      <MenuRadioGroup aria-label={label} value={value ?? ''} onValueChange={(next) => onChange(String(next))}>
        {options.map((option) => <MenuRadioItem key={option.value} value={option.value} closeOnSelect className={row}>
          <Tick on={option.value === value} /><span className="min-w-0 flex-1">{option.label}</span>
        </MenuRadioItem>)}
      </MenuRadioGroup>
    </MenuContent>
  </Menu>;
}

/** One choice from a searchable list in named groups, with the settings of what is chosen under it. */
export function GroupedPicker({ label, hint, searchLabel, groups, value, onValueChange, onOpenChange, disabled, triggerDetail, settings = [], settingsNotice, footer }: {
  label: string;
  /** Shown on hovering the trigger, with the key that opens it. */
  hint?: { text: string; shortcut?: string };
  searchLabel: string;
  groups: readonly PickerGroup[];
  value: string;
  onValueChange(value: string): void;
  onOpenChange?(open: boolean): void;
  disabled?: boolean;
  /** Beside the chosen item in the trigger, while there is room. */
  triggerDetail?: string;
  settings?: readonly PickerSetting[];
  /** In place of settings that are not there yet: a wait, or why they failed. */
  settingsNotice?: ReactNode;
  /** An action under everything else, such as one that adds to the groups. */
  footer?(close: () => void): ReactNode;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (settled === value) return;
    const timer = window.setTimeout(() => setSettled(value), 150);
    return () => window.clearTimeout(timer);
  }, [settled, value]);
  const find = (choice: string) => groups.flatMap((group) => group.items.map((item) => ({ group, item }))).find(({ item }) => item.value === choice);
  const selected = find(value);
  const details = settings.flatMap((setting) => {
    const chosen = setting.options.find((option) => option.value === setting.value)?.label;
    return chosen ? [`${setting.label} ${chosen}`] : [];
  });
  const description = selected && [selected.item.label, selected.group.label, ...details].join(', ');
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const found = groups.map((group) => ({ group, items: group.items.filter((item) => {
    const searchable = [group.label, item.label, item.detail, ...(item.keywords ?? [])].join(' ').toLowerCase();
    return !item.hidden && terms.every((term) => searchable.includes(term));
  }) })).filter(({ items }) => items.length);

  function changeOpen(next: boolean) {
    if (next) setQuery('');
    setOpen(next);
    onOpenChange?.(next);
  }
  const close = () => changeOpen(false);

  return <Popover presentation="auto" open={open} onOpenChange={changeOpen}>
    {/* Beside the button, clear of Send right above it. */}
    <Hinted hint={hint} side="left"><PopoverTrigger type="button" aria-label={label} aria-description={description} disabled={disabled || !groups.length}
      className="ui-press ui-chip max-w-full text-ink enabled:hover:bg-raised data-open:bg-selected disabled:opacity-60">
      <span className="relative flex min-w-0">
        {(settled === value ? [value] : [settled, value]).map((choice) => {
          const leaving = choice !== value;
          const shown = leaving ? find(choice) : selected;
          if (leaving && !shown) return null;
          return <span key={choice} aria-hidden={leaving} className="picker-choice flex min-w-0 items-center gap-2">
            {shown?.group.icon && <span aria-hidden="true" className="grid shrink-0 place-items-center text-muted">{shown.group.icon}</span>}
            <span className="min-w-0 truncate">{shown?.item.label ?? label}</span>
          </span>;
        })}
      </span>
      {triggerDetail && <span className="max-w-20 shrink-0 truncate font-normal text-subtle @max-md:hidden">{triggerDetail}</span>}
    </PopoverTrigger></Hinted>
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12} initialFocus={pickerFocus('#' + inputId)}
      className={`${menuSurface} flex max-h-[min(30rem,var(--available-height,30rem))] w-68 max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden p-0 data-[presentation=sheet]:h-[70dvh] data-[presentation=sheet]:w-full data-[presentation=sheet]:max-w-none`}>
      <PopoverTitle className="sr-only">{label}</PopoverTitle>
      <Command filter={false} defaultValue={value} query={query} onQueryChange={setQuery} className="flex min-h-0 w-full flex-1 flex-col border-0 bg-transparent">
        <div className="rule-b ui-focus-proxy flex h-9 shrink-0 items-center gap-2 px-3">
          <span aria-hidden="true" className={`${iconColumn} text-subtle`}><SearchIcon size={16} /></span>
          <CommandInput id={inputId} aria-label={searchLabel} placeholder={searchLabel} autoComplete="off"
            onKeyDown={(event) => { if (event.key === 'Enter' && !found.length) event.preventDefault(); }}
            className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" />
        </div>
        <Groups>
          <CommandEmpty className="hidden p-2 text-xs text-muted data-empty:block">No matches. Try another search.</CommandEmpty>
          {/* The box around it scrolls. The list's own overflow and scroll containment would trap the wheel. */}
          <CommandList aria-label={label} className="max-h-none overflow-visible overscroll-auto p-0">
            {found.map(({ group, items }, index) => <CommandGroup key={group.id} className={`p-0 ${index ? 'rule-t mt-1 pt-1' : ''}`}>
              <CommandGroupLabel className="flex min-h-control items-center gap-2 px-2 py-0 text-caption font-semibold text-subtle">
                {group.icon && <span aria-hidden="true" className={iconColumn}>{group.icon}</span>}{group.label}
              </CommandGroupLabel>
              {items.map((item) => <CommandItem key={item.value} value={item.value} label={item.label} data-chosen={item.value === value ? '' : undefined}
                aria-description={item.value === value ? 'Current' : undefined} className={row}
                onSelect={() => { close(); if (item.value !== value) onValueChange(item.value); }}>
                <Tick on={item.value === value} />
                <span className="min-w-0 flex-1 wrap-anywhere">{item.label}
                  {item.detail && <small className="block text-xs text-subtle">{item.detail}</small>}
                </span>
              </CommandItem>)}
            </CommandGroup>)}
          </CommandList>
        </Groups>
      </Command>
      {(settings.length > 0 || settingsNotice) && <div className="rule-t shrink-0 p-1">
        {settings.map((setting) => <SettingRow key={setting.id} setting={setting} disabled={disabled} />)}
        {settingsNotice}
      </div>}
      {footer && <div className="rule-t shrink-0 p-1">{footer(close)}</div>}
    </PopoverContent>
  </Popover>;
}
