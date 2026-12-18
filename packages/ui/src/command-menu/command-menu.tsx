import { useId, useState } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandItemIcon, CommandList } from '@ui-sdk/react/command';
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { CommandIcon, FileTextIcon, SearchIcon, TerminalIcon, ArrowDownIcon, ArrowUpIcon, CornerDownLeftIcon } from '../icons';

export interface CommandMenuItem {
  id: string;
  title: string;
  source?: string;
  kind?: 'conversation' | 'action';
  /** The key that runs it, shown at the end of the row. */
  shortcut?: string;
  keywords?: readonly string[];
}

/** A controlled dialog with searchable commands and focus restoration. */
export function CommandMenu({ open, onOpenChange, items, onSelect, conversationSearch }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly CommandMenuItem[];
  onSelect: (id: string) => void;
  conversationSearch?: { onQueryChange(query: string): void; pending: boolean; error: boolean; hasQuery: boolean; maxLength: number };
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [pointer, setPointer] = useState(false);

  function changeOpen(next: boolean) {
    if (!next) setPointer(false);
    onOpenChange(next);
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogBackdrop className="ui-dialog-backdrop" />
    <DialogContent initialFocus={'#' + inputId}
      className="ui-dialog-surface ui-dialog-motion fixed inset-auto top-[min(14dvh,7rem)] left-1/2 z-50 m-0 block w-[min(34rem,calc(100%-1.5rem))] -translate-x-1/2 overflow-hidden p-0">
      <DialogTitle className="sr-only">Search</DialogTitle>
      <Command className="group/command w-full rounded-field border-0 bg-transparent" data-modality={pointer ? 'pointer' : 'keyboard'}
        onQueryChange={conversationSearch?.onQueryChange}
        onKeyDownCapture={() => setPointer(false)}>
        <div className="rule-b ui-focus-proxy flex min-w-0 items-center gap-3 px-3.5">
          <SearchIcon size={17} className="shrink-0 text-muted" />
          <CommandInput id={inputId}
            aria-label={conversationSearch ? 'Search conversations and commands' : 'Search commands'}
            placeholder={conversationSearch ? 'Search conversations and commands' : 'Search commands'}
            maxLength={conversationSearch?.maxLength}
            autoComplete="off" className="ui-focus-delegate h-12 min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-muted" />
          <DialogClose aria-label="Close search"
            className="ui-control h-6 min-w-8 shrink-0 rounded-control border-0 bg-raised px-1.5 font-mono text-caption text-muted hover:bg-selected hover:text-ink">
            Esc
          </DialogClose>
        </div>
        <CommandEmpty className="hidden px-3.5 py-4 data-empty:block">
          {conversationSearch
            ? <p className="text-ui text-muted">{conversationSearch.pending ? 'Searching conversations'
              : conversationSearch.hasQuery ? 'No matching conversations or commands.' : 'Find a past conversation by its title or messages.'}</p>
            : <>
              <p className="text-ui font-medium">{items.length ? 'No matching commands.' : 'No commands available.'}</p>
              <p className="mt-0.5 text-xs text-muted">{items.length
                ? 'Try a different command name or ID.' : 'Enable an extension to add commands.'}</p>
            </>}
        </CommandEmpty>
        {conversationSearch?.error && <p role="status" className="px-3.5 py-2 text-xs text-muted">Saved conversations are unavailable.</p>}
        <CommandList className="max-h-[min(45dvh,22rem)] overflow-y-auto overscroll-contain p-1.5 empty:p-0"
          onPointerMove={() => setPointer(true)}>
          {items.map((item) => <CommandItem key={item.id} value={item.id} label={item.title}
            keywords={item.keywords ? [...item.keywords] : item.source ? [item.id, item.source] : [item.id]}
            className="ui-control group flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-field px-2 py-1.5 text-ink hover:bg-raised data-highlighted:bg-selected group-data-[modality=keyboard]/command:data-highlighted:ui-focus-ring"
            onSelect={() => { changeOpen(false); onSelect(item.id); }}>
            <CommandItemIcon className="grid size-control shrink-0 place-items-center rounded-control bg-raised text-muted group-data-highlighted:bg-edge group-data-highlighted:text-ink">
              {item.kind === 'conversation' ? <FileTextIcon size={14} />
                : item.kind === 'action' ? <CommandIcon size={14} /> : <TerminalIcon size={14} />}
            </CommandItemIcon>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ui leading-5 font-medium">{item.title}</span>
              <span className="block truncate text-xs text-muted">{item.source ?? item.id}</span>
            </span>
            {item.shortcut && <kbd aria-hidden="true" className="shrink-0 border-0 bg-transparent p-0 font-sans text-caption text-subtle">{item.shortcut}</kbd>}
          </CommandItem>)}
        </CommandList>
      </Command>
      {items.length > 0 && <div className="rule-t flex flex-wrap justify-end gap-x-3 gap-y-1 px-3 py-1.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><kbd className="ui-keycap"><ArrowUpIcon size={11} /><span className="sr-only">Up arrow</span></kbd><kbd className="ui-keycap"><ArrowDownIcon size={11} /><span className="sr-only">Down arrow</span></kbd> Navigate</span>
        <span className="inline-flex items-center gap-1"><kbd className="ui-keycap"><CornerDownLeftIcon size={11} /><span className="sr-only">Enter</span></kbd> {conversationSearch ? 'Select' : 'Run'}</span>
      </div>}
    </DialogContent>
  </Dialog>;
}
