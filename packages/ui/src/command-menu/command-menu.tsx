import { Keycaps } from '../keycaps/keycaps';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button as BaseButton } from '@ui-sdk/react/button';
import { Command, CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { Button } from '../button/button';
import { CommandIcon, PinIcon, SearchIcon, XIcon } from '../icons';

export interface CommandMenuItem {
  id: string;
  title: string;
  icon?: ReactNode;
  detail?: string;
  time?: string;
  shortcut?: string;
  snippet?: string;
  status?: string;
  failed?: boolean;
  pinned?: boolean;
  pinnable?: boolean;
  verb?: string;
}

export function CommandMenu({ open, onOpenChange, groups, onSelect, filters, query, onQueryChange,
  label, maxLength, empty, pending, message, onPin, mod }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  groups: ReadonlyMap<string, readonly CommandMenuItem[]>;
  onSelect(id: string): void;
  filters?: { names: readonly string[]; value: string; onChange(name: string): void };
  query: string;
  onQueryChange(query: string): void;
  label: string;
  maxLength?: number;
  empty: string;
  pending?: boolean;
  message?: string;
  onPin?(id: string): void;
  mod?: string;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [pointer, setPointer] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const scope = filters?.value ?? 'All';
  const results = [...groups.values()].flat();
  const active = results.find(item => item.id === highlight) ?? results[0];

  useEffect(() => {
    setHighlight(null);
    setPointer(false);
    list.current?.scrollTo(0, 0);
  }, [scope, query, open]);

  function pin() {
    if (active && active.pinnable !== false) onPin?.(active.id);
    input.current?.focus();
  }

  function changeOpen(next: boolean) {
    onOpenChange(next);
    if (!next) onQueryChange('');
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogBackdrop className="ui-dialog-backdrop backdrop-blur-xs"/>
    <DialogContent initialFocus={'#' + inputId} className="ui-dialog-surface fixed inset-auto top-[min(14dvh,7rem)] left-1/2 z-50 m-0 flex h-[min(26.25rem,84dvh)] flex-col w-[min(40rem,calc(100%-1rem))] -translate-x-1/2 overflow-hidden p-0"
      onKeyDownCapture={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          changeOpen(false);
        }
        if (onPin && !event.nativeEvent.isComposing && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'p') {
          event.preventDefault();
          if (!event.repeat) pin();
        }
      }}>
      <DialogTitle className="sr-only">Search</DialogTitle>
      <Command aria-label={label} query={query} onQueryChange={onQueryChange} filter={false}
        value={active?.id ?? null} onValueChange={setHighlight} className="group/command flex min-h-0 w-full flex-1 flex-col border-0 bg-transparent" data-modality={pointer ? 'pointer' : 'keyboard'}
        onKeyDownCapture={() => setPointer(false)}>
        <div className="ui-focus-proxy flex h-14 shrink-0 items-center gap-3 px-4 text-muted">
          {pending ? <span role="status" className="grid size-5 place-items-center"><span aria-hidden="true" className="command-progress size-4 rounded-full ui-round border-2 border-info border-t-transparent"/><span className="sr-only">Searching</span></span>
            : <SearchIcon size={19}/>}
          <CommandInput id={inputId} maxLength={maxLength} ref={input} aria-label={label} autoComplete="off"
            placeholder={scope === 'All' ? filters ? 'Search workspace' : label : 'Search ' + scope.toLowerCase()}
            className="ui-focus-delegate min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-ink placeholder:text-subtle"/>
          <DialogClose className="ui-press grid size-control shrink-0 place-items-center rounded-control border-0 bg-transparent text-muted hover:bg-raised hover:text-ink" aria-label="Close search" title="Close (Esc)"><XIcon size={16}/></DialogClose>
        </div>
        {filters && <div className="rule-b grid shrink-0 grid-cols-3 gap-1 px-3 py-2 min-[520px]:flex">
          {filters.names.map(name => <BaseButton key={name} aria-pressed={scope === name}
            onClick={() => { filters.onChange(name); input.current?.focus(); }}
            className="h-control rounded-control border-0 bg-transparent px-3 text-xs font-medium text-muted hover:bg-raised aria-pressed:bg-selected aria-pressed:text-ink">{name}</BaseButton>)}
        </div>}
        <CommandList onPointerMove={() => setPointer(true)} ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 empty:hidden">
          {[...groups].map(([group, items]) => <CommandGroup key={group} className="mb-2 last:mb-0">
            <CommandGroupLabel className="block px-3 py-1 text-caption font-semibold text-subtle">{group}</CommandGroupLabel>
            {items.map(item => (
              <CommandItem key={item.id} value={item.id} label={item.title} onSelect={() => { changeOpen(false); onSelect(item.id); }}
                className="flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-ui text-ink data-highlighted:bg-selected group-data-[modality=keyboard]/command:data-highlighted:outline-2 group-data-[modality=keyboard]/command:data-highlighted:-outline-offset-2 group-data-[modality=keyboard]/command:data-highlighted:outline-ink">
                <span className="shrink-0 text-muted">{item.icon ?? <CommandIcon size={17}/>}</span>
                <span className="min-w-0 flex-1 wrap-anywhere">{item.title}
                  {item.snippet && <span className="block text-xs text-muted">{item.snippet}</span>}</span>
                {item.status && <span className={item.failed ? 'text-xs text-danger' : 'text-xs text-caution'}>{item.status}</span>}
                {item.detail && !item.status && <span className="max-w-1/3 wrap-anywhere text-right text-xs text-muted">{item.detail}</span>}
                {item.time && <span className="w-7 shrink-0 text-right text-xs text-muted">{item.time}</span>}
                {item.shortcut && <Keycaps keys={item.shortcut} />}
                {item.pinned && <PinIcon size={14} aria-label="Pinned" className="text-muted"/>}
              </CommandItem>
            ))}
          </CommandGroup>)}
        </CommandList>
        {message && <p role="status" className="shrink-0 px-4 py-2 text-xs text-muted">{message}</p>}
        {!active && !pending && <div className="grid flex-1 content-center justify-items-center gap-2 py-6" role="status">
          <span>{empty}</span>
          {(scope !== 'All' || query) && <Button variant="secondary" onClick={() => {
            if (scope === 'All') onQueryChange('');
            else filters?.onChange('All');
            input.current?.focus();
          }}>{scope === 'All' ? 'Clear search' : 'Search all'}</Button>}
        </div>}
      </Command>
      {active && <footer className="rule-t flex min-h-11 shrink-0 flex-wrap items-center justify-end gap-4 px-4 py-2 text-caption text-muted">
          {onPin && active.pinnable !== false && <BaseButton aria-label={active.pinned ? 'Unpin' : 'Pin'} aria-keyshortcuts={mod === '⌘' ? 'Meta+P' : 'Control+P'} onClick={pin} className="mr-auto flex items-center gap-2 border-0 bg-transparent p-0 text-caption text-muted hover:text-ink">
            <kbd className="ui-keycap">{mod}P</kbd>{active.pinned ? 'Unpin' : 'Pin'}
          </BaseButton>}
          <span className="flex items-center gap-1"><kbd className="ui-keycap">↑</kbd><kbd className="ui-keycap">↓</kbd> Navigate</span>
          <span className="flex items-center gap-1"><kbd className="ui-keycap">↵</kbd>{active.verb ?? 'Open'}</span>
      </footer>}
    </DialogContent>
  </Dialog>;
}
