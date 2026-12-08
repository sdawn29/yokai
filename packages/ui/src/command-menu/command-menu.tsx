import { useId } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { SearchIcon, XIcon } from '../icons';

export interface CommandMenuItem {
  id: string;
  title: string;
}

/** A controlled dialog with searchable commands and focus restoration. */
export function CommandMenu({ open, onOpenChange, items, onSelect }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly CommandMenuItem[];
  onSelect: (id: string) => void;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent initialFocus={'#' + inputId}
      className="fixed top-[12vh] left-1/2 z-50 w-[min(35rem,calc(100%-2rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-edge bg-panel text-ink shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-[2px]">
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <Command>
        <div className="flex items-center gap-2 border-b border-line p-3">
          <div className="ui-inset ui-input-shell flex min-w-0 flex-1 items-center gap-2 pl-3">
            <SearchIcon size={16} className="shrink-0 text-muted" aria-hidden="true" />
            <CommandInput id={inputId} aria-label="Search commands" placeholder="Search commands…"
              autoComplete="off" className="ui-input ui-input-embedded min-w-0 flex-1 py-2.5 pr-3" />
          </div>
          <DialogClose aria-label="Close command palette" className="ui-control rounded-lg p-2 text-muted hover:bg-selected hover:text-ink">
            <XIcon size={16} aria-hidden="true" />
          </DialogClose>
        </div>
        <CommandEmpty className="hidden px-5 py-4 text-sm text-muted data-empty:block">
          {items.length ? 'No matching commands.' : 'Enable an extension to add commands.'}
        </CommandEmpty>
        <CommandList className="max-h-[45vh] overflow-auto p-2">
          {items.map((item) => <CommandItem key={item.id} value={item.id} keywords={[item.title]}
            className="ui-control flex min-w-0 cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-transparent px-3 py-2.5 text-sm hover:bg-raised data-highlighted:border-edge data-highlighted:bg-selected aria-selected:bg-selected"
            onSelect={() => { onOpenChange(false); onSelect(item.id); }}>
            <span>{item.title}</span><code className="break-all text-xs text-muted">{item.id}</code>
          </CommandItem>)}
        </CommandList>
      </Command>
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line bg-sidebar px-4 py-2.5 text-xs text-muted">
        <span><kbd className="ui-keycap">↑</kbd> <kbd className="ui-keycap">↓</kbd> Move</span>
        <span><kbd className="ui-keycap">Enter</kbd> Run</span>
        <span><kbd className="ui-keycap">Esc</kbd> Close</span>
      </div>
    </DialogContent>
  </Dialog>;
}
