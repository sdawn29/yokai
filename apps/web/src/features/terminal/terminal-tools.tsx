import { useEffect, useRef, useState } from 'react';
import type { SearchAddon } from '@xterm/addon-search';
import { ActionMenu, ArrowDownIcon, ArrowUpIcon, CopyIcon, EllipsisIcon, EraserIcon, IconButton, MessageIcon, SearchField, SearchIcon, SettingsIcon, XIcon } from '@yokai/ui';
import { mac, useHint } from '../shortcuts';

/** Pressing a button must not take what is selected, or the keyboard, from the terminal. */
const keep = (event: { preventDefault(): void }) => event.preventDefault();

/** What can be done with the output, over its corner. With a selection, Copy takes the place of Find. */
export function TerminalTools({ selected, clears, onAdd, onFind, onCopy, onCopyAll, onClear, onSettings }: {
  selected: boolean;
  /** Not while a program draws the whole screen, which would only be left broken. */
  clears: boolean;
  onAdd(): void; onFind(): void; onCopy(): void; onCopyAll(): void; onClear(): void; onSettings(): void;
}) {
  const hint = useHint('thread.find');
  return <div role="group" aria-label="Terminal tools" className="ui-overlay-surface ui-edge absolute end-4 top-2 z-10 flex rounded-control">
    <IconButton label={selected ? 'Add selection to message' : 'Add output to message'} side="bottom" onMouseDown={keep} onClick={onAdd}><MessageIcon size={16} /></IconButton>
    {selected ? <IconButton label="Copy selection" side="bottom" onMouseDown={keep} onClick={onCopy}><CopyIcon size={16} /></IconButton>
      // Elsewhere than on a Mac, the key with Ctrl belongs to the shell.
      : <IconButton label="Find in terminal" shortcut={mac ? hint.text : undefined} side="bottom" onMouseDown={keep} onClick={onFind}><SearchIcon size={16} /></IconButton>}
    <ActionMenu label="Terminal options" align="end" trigger={<EllipsisIcon size={16} />} items={[
      { value: 'copy', label: 'Copy all output', icon: <CopyIcon size={16} /> },
      { value: 'clear', label: 'Clear', icon: <EraserIcon size={16} />, disabled: !clears },
      { value: 'settings', label: 'Terminal settings', icon: <SettingsIcon size={16} />, separated: true },
    ]} onAction={(value) => { if (value === 'copy') onCopyAll(); else if (value === 'clear') onClear(); else onSettings(); }} />
  </div>;
}

/** Searches everything the terminal keeps, not only what is on screen. */
export function TerminalFind({ search, border, onClose }: { search: SearchAddon; /** Around the match being looked at. */ border: string; onClose(): void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState({ resultIndex: -1, resultCount: 0 });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const results = search.onDidChangeResults(setFound);
    return () => { results.dispose(); search.clearDecorations(); };
  }, [search]);
  const step = (by: 1 | -1, term = query, incremental = false) => {
    // The overview ruler is not drawn, but its colors have to be given.
    const decorations = { activeMatchBorder: border, matchOverviewRuler: border, activeMatchColorOverviewRuler: border };
    if (by > 0) search.findNext(term, { decorations, incremental });
    else search.findPrevious(term, { decorations });
  };
  const { resultIndex, resultCount } = found;
  const searching = Boolean(query);
  return <div role="search" aria-label="Find in terminal" className="ui-thread-find absolute end-2 top-2 z-10 flex w-[min(22rem,calc(100%-1rem))] items-center gap-1" onKeyDown={(event) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') onClose();
    else if (event.key === 'Enter' && event.target === input.current) step(event.shiftKey ? -1 : 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }}>
    <SearchIcon size={16} aria-hidden="true" className="ms-2 shrink-0 text-subtle" />
    <SearchField ref={input} autoFocus label="Find in terminal" value={query} maxLength={200} spellCheck={false} autoComplete="off" className="min-w-0 flex-1 border-0! bg-transparent!"
      onValueChange={(value) => {
        setQuery(value);
        if (value) return step(1, value, true);
        search.clearDecorations();
        setFound({ resultIndex: -1, resultCount: 0 });
      }} />
    <span aria-live="polite" className={`min-w-10 text-center text-xs tabular-nums ${searching && !resultCount ? 'text-danger' : 'text-subtle'}`}>
      {/* Past the most it marks, the addon no longer says which one this is. */}
      {!searching ? '' : resultCount && resultIndex < 0 ? `${resultCount}+` : `${resultIndex + 1}/${resultCount}`}</span>
    <IconButton label="Previous match" side="bottom" disabled={!resultCount} onClick={() => step(-1)}><ArrowUpIcon size={16} /></IconButton>
    <IconButton label="Next match" side="bottom" disabled={!resultCount} onClick={() => step(1)}><ArrowDownIcon size={16} /></IconButton>
    <IconButton label="Close find" side="bottom" onClick={onClose}><XIcon size={16} /></IconButton>
  </div>;
}
