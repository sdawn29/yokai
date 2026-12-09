import { useId, useState } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandItemIcon, CommandList } from '@ui-sdk/react/command';
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { SearchIcon, TerminalIcon } from '../icons';

export interface CommandMenuItem {
  id: string;
  title: string;
  source?: string;
}

/** A controlled dialog with searchable commands and focus restoration. */
export function CommandMenu({ open, onOpenChange, items, onSelect }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly CommandMenuItem[];
  onSelect: (id: string) => void;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [pointer, setPointer] = useState(false);

  function changeOpen(next: boolean) {
    if (!next) setPointer(false);
    onOpenChange(next);
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogBackdrop className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px]" />
    <DialogContent initialFocus={'#' + inputId}
      className="ui-edge ui-squircle fixed inset-auto top-[min(14dvh,7rem)] left-1/2 z-50 m-0 block w-[min(34rem,calc(100%-1.5rem))] -translate-x-1/2 overflow-hidden rounded-overlay bg-panel p-0 text-ink shadow-[0_18px_56px_#000a]">
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <Command className="group/command w-full border-0 bg-transparent" data-modality={pointer ? 'pointer' : 'keyboard'}
        onKeyDownCapture={() => setPointer(false)}>
        <div className="rule-b flex min-w-0 items-center gap-3 px-3.5">
          <SearchIcon size={17} className="shrink-0 text-muted" />
          <CommandInput id={inputId} aria-label="Search commands" placeholder="Search commands…"
            autoComplete="off" className="h-12 min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-ink placeholder:text-muted focus:outline-none" />
          <DialogClose aria-label="Close command palette"
            className="ui-control h-6 min-w-8 shrink-0 rounded-control border-0 bg-raised px-1.5 font-mono text-[11px] text-muted hover:bg-selected hover:text-ink">
            Esc
          </DialogClose>
        </div>
        <CommandEmpty className="hidden px-3.5 py-4 data-empty:block">
          <p className="text-[13px] font-medium">{items.length ? 'No matching commands.' : 'No commands available.'}</p>
          <p className="mt-0.5 text-xs text-muted">{items.length
            ? 'Try a different command name or ID.' : 'Enable an extension to add commands.'}</p>
        </CommandEmpty>
        <CommandList className="max-h-[min(45dvh,22rem)] overflow-y-auto overscroll-contain p-1.5 empty:p-0"
          onPointerMove={() => setPointer(true)}>
          {items.map((item) => <CommandItem key={item.id} value={item.id} label={item.title}
            keywords={item.source ? [item.id, item.source] : [item.id]}
            className="ui-control group flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-field px-2 py-1.5 text-ink outline-focus -outline-offset-1 hover:bg-raised data-highlighted:bg-selected group-data-[modality=keyboard]/command:data-highlighted:outline"
            onSelect={() => { changeOpen(false); onSelect(item.id); }}>
            <CommandItemIcon className="grid size-control shrink-0 place-items-center rounded-control bg-raised text-muted group-data-highlighted:bg-action group-data-highlighted:text-ink">
              <TerminalIcon size={14} />
            </CommandItemIcon>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] leading-5 font-medium">{item.title}</span>
              <span className="block truncate text-xs text-muted">{item.source ?? item.id}</span>
            </span>
          </CommandItem>)}
        </CommandList>
      </Command>
      {items.length > 0 && <div className="rule-t flex flex-wrap justify-end gap-x-3 gap-y-1 bg-sidebar px-3 py-1.5 text-xs text-muted">
        <span><kbd className="ui-keycap">↑</kbd> <kbd className="ui-keycap">↓</kbd> Navigate</span>
        <span><kbd className="ui-keycap">↵</kbd> Run</span>
      </div>}
    </DialogContent>
  </Dialog>;
}
