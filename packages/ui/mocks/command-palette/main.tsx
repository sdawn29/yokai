import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Command, CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import {
  BaseButton, BlocksIcon, Button, ChevronRightIcon, CommandIcon, ComposeIcon, DiffIcon, FileTypeIcon,
  FolderIcon, PinIcon, SearchIcon, SettingsIcon, TerminalIcon, TriangleAlertIcon, WrenchIcon,
} from '../../src';
import { YokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import { actionList } from '../../../../apps/web/src/features/shortcuts/actions';
import { formatChord } from '../../../../apps/web/src/features/shortcuts/chords';
import './style.css';

const mac = navigator.platform.includes('Mac');
const mod = mac ? '⌘' : 'Ctrl+';
const scopes = ['All', 'Threads', 'Projects', 'Files', 'Actions', 'Extensions'] as const;
type Scope = typeof scopes[number];
interface Entry {
  id: string;
  title: string;
  kind: Exclude<Scope, 'All'>;
  icon?: typeof SearchIcon;
  detail?: string;
  message?: string;
  time?: string;
  shortcut?: string;
  group?: string;
  attention?: boolean;
}

const samples: [string, string, string, string][] = [
  ['Update the release workflow', 'Yokai', '2m', 'Review the request to edit the build script before continuing.'],
  ['Polish the model picker', 'Yokai', '8m', 'Keep the selected model visible while searching providers.'],
  ['Draft launch notes', 'Website', '24m', 'Summarize the latest changes for the December release.'],
  ['Fix keyboard focus in search', 'Yokai', '1h', 'Return focus to the launcher when the dialog closes.'],
  ['Compare onboarding flows', 'Research', '3h', 'Compare the first session across three desktop apps.'],
  ['Audit light theme contrast', 'Website', '1d', 'Check the contrast of secondary labels.'],
];
const threads: Entry[] = samples.map(([title, detail, time, message], i) => ({
  id: 'thread-' + i, title, detail, time, message, kind: 'Threads', attention: i === 0,
}));
const icons: Record<string, typeof SearchIcon> = {
  'thread.new': ComposeIcon, 'side.changes': DiffIcon, 'side.terminal': TerminalIcon, 'app.settings': SettingsIcon,
};
const quick = ['thread.new', 'side.changes', 'side.terminal'];
const entries: Entry[] = [
  ...threads,
  ...['Yokai', 'Website', 'Research'].map((title): Entry => ({
    id: title, kind: 'Projects', title, icon: FolderIcon, detail: threads.filter(t => t.detail === title).length + ' threads',
  })),
  ...['docs/DESIGN.md', 'docs/WORKBENCH.md', 'packages/ui/src/theme.css', 'apps/web/src/features/command-palette/command-palette.tsx', 'README.md']
    .map((id): Entry => ({ id, title: id.split('/').at(-1)!, detail: id.slice(0, id.lastIndexOf('/') + 1) || 'Yokai', kind: 'Files' })),
  ...actionList.filter(a => !['app.search', 'thread.delete', 'composer.stop', 'composer.send'].includes(a.id))
    .map(({ id, label, group, chord }): Entry => ({
      id, title: label, group, kind: 'Actions', shortcut: chord && formatChord(chord, mac), icon: icons[id] ?? CommandIcon,
    })),
  { id: 'example.hello.greet', title: 'Say hello', detail: 'Hello Yokai', kind: 'Extensions', icon: BlocksIcon },
  { id: 'github', title: 'Read GitHub pull request', detail: 'GitHub', kind: 'Extensions', icon: WrenchIcon },
  { id: 'jira', title: 'Read Jira issue', detail: 'Jira', kind: 'Extensions', icon: WrenchIcon },
];
const lookup = (id: string) => entries.find(entry => entry.id === id)!;

function Mock() {
  const [open, setOpen] = useState(true);
  const [scope, setScope] = useState<Scope>('All');
  const [query, setQuery] = useState('');
  const [pins, setPins] = useState(['thread-1', 'Yokai']);
  const [recent, setRecent] = useState(['thread-2', 'thread-3', 'thread-4', 'thread-5']);
  const [selected, setSelected] = useState<Entry>();
  const [highlight, setHighlight] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const needle = query.trim().toLowerCase();
  const home = !needle && scope === 'All';
  const groups = new Map<string, Entry[]>();
  function add(group: string, items: Entry[]) {
    if (items.length) groups.set(group, items);
  }
  if (home) {
    add('Needs you', threads.filter(t => t.attention));
    add('Pinned', pins.map(lookup).filter(t => !t.attention));
    const visibleRecent = recent.filter(id => !pins.includes(id)).slice(0, 3);
    add('Recent', visibleRecent.map(lookup));
    add('Quick actions', quick.filter(id => !pins.includes(id) && !visibleRecent.includes(id)).map(lookup));
  } else {
    for (const entry of entries) {
      if (scope !== 'All' && entry.kind !== scope) continue;
      const text = [entry.title, entry.detail, entry.id, entry.message, entry.group, entry.kind].join(' ').toLowerCase();
      if (!needle.split(/\s+/).every(word => text.includes(word))) continue;
      const group = scope === 'Actions' ? entry.group! : entry.kind;
      add(group, [...groups.get(group) ?? [], entry]);
    }
  }
  const results = [...groups.values()].flat();
  const active = results.find(item => item.id === highlight) ?? results[0];
  const pinned = active && pins.includes(active.id);
  function pin() {
    if (active) setPins(pinned ? pins.filter(id => id !== active.id) : [active.id, ...pins]);
    input.current?.focus();
  }
  function choose(item: Entry) {
    if (!item.attention) setRecent([item.id, ...recent.filter(id => id !== item.id)]);
    setSelected(item);
    setOpen(false);
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(value => !value);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!open) {
      setQuery('');
      setScope('All');
      setHighlight(null);
      launcher.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
    setHighlight(null);
  }, [scope, query]);

  return <main className="flex h-dvh bg-canvas text-ui text-ink">
    <aside className="hidden w-60 flex-col gap-3 bg-sidebar p-4 md:flex">
      <div className="flex items-center gap-2 py-1 font-semibold"><YokaiMark /> Yokai</div>
      <span className="flex items-center gap-2"><ComposeIcon size={16}/> New thread</span>
      <BaseButton className="flex items-center gap-2 border-0 bg-transparent p-0" onClick={() => setOpen(true)}><SearchIcon size={16}/> Search <span className="ml-auto text-muted">{mod}K</span></BaseButton>
      {['Yokai', 'Website', 'Research'].map(name => <div key={name} className="mt-3 grid gap-2 text-muted">
        <span className="flex items-center gap-2 text-ink"><FolderIcon size={16}/>{name}</span>
        {threads.filter(t => t.detail === name).map(t => <span key={t.id} className="pl-6">{t.title}</span>)}
      </div>)}
      <span className="mt-auto flex items-center gap-2"><SettingsIcon size={16}/> Settings</span>
    </aside>
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="rule-b flex h-12 items-center gap-2 px-4 text-muted">Yokai <ChevronRightIcon size={12}/> {selected?.kind ?? 'New thread'}</header>
      <div className="m-auto grid justify-items-center gap-4 px-4 text-center">
        <YokaiMark size={44}/>
        <h1 className="text-xl font-semibold">{selected?.title ?? 'Command palette'}</h1>
        <p className="text-muted">{selected?.message ?? selected?.detail ?? 'Interactive preview'}</p>
        <Button ref={launcher} variant="secondary" onClick={() => setOpen(true)}>Open search <kbd className="ui-keycap">{mod}K</kbd></Button>
      </div>
      <p className="p-4 text-center text-xs text-subtle">Mock workspace · Actions are simulated</p>
    </section>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogBackdrop className="ui-dialog-backdrop backdrop-blur-xs"/>
      <DialogContent initialFocus="#search" className="ui-dialog-surface fixed inset-auto top-[min(14dvh,7rem)] left-1/2 z-50 m-0 block w-[min(40rem,calc(100%-1rem))] -translate-x-1/2 overflow-hidden p-0"
        onKeyDownCapture={event => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'p') {
            event.preventDefault();
            pin();
          }
        }}>
        <DialogTitle className="sr-only">Search Yokai</DialogTitle>
        <Command aria-label="Workspace search" query={query} onQueryChange={setQuery} filter={false}
          value={active?.id ?? null} onValueChange={setHighlight} className="w-full border-0 bg-transparent">
          <div className="ui-focus-proxy flex h-14 items-center gap-3 px-4 text-muted">
            <SearchIcon size={19}/>
            <CommandInput id="search" ref={input} aria-label="Search workspace" autoComplete="off"
              placeholder={scope === 'All' ? 'Search workspace' : 'Search ' + scope.toLowerCase()}
              className="ui-focus-delegate min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-ink placeholder:text-subtle"/>
            <DialogClose className="ui-keycap h-6 px-2 text-muted hover:bg-selected" aria-label="Close search">Esc</DialogClose>
          </div>
          <div className="rule-b grid grid-cols-3 gap-1 px-3 py-2 min-[460px]:flex">
            {scopes.map(name => <BaseButton key={name} aria-pressed={scope === name}
              onClick={() => { setScope(name); input.current?.focus(); }}
              className="rounded-md border-0 bg-transparent px-2 py-1 text-xs font-medium text-muted hover:bg-raised aria-pressed:bg-selected aria-pressed:text-ink">{name}</BaseButton>)}
          </div>
          <CommandList ref={list} className="max-h-[max(6rem,calc(84dvh-13rem))] min-[460px]:max-h-[max(6rem,calc(84dvh-11rem))] overflow-y-auto overscroll-contain p-2 empty:hidden">
            {[...groups].map(([group, items]) => <CommandGroup key={group} className="mb-2 last:mb-0">
              <CommandGroupLabel className="block px-3 py-1.5 text-caption font-semibold text-subtle">{group}</CommandGroupLabel>
              {items.map(item => {
                const Icon = item.icon ?? (item.attention ? TriangleAlertIcon : ComposeIcon);
                const snippet = needle && item.message?.toLowerCase().includes(needle) ? item.message : '';
                return <CommandItem key={item.id} value={item.id} label={item.title} onSelect={() => choose(item)}
                  className="flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-ui text-ink data-highlighted:bg-selected">
                  {item.kind === 'Files' ? <FileTypeIcon path={item.id} size={17}/> :
                    <Icon size={17} className={item.attention ? 'shrink-0 text-caution' : 'shrink-0 text-muted'}/>}
                  <span className="min-w-0 flex-1 wrap-anywhere">{item.title}
                    {snippet && <span className="block text-xs text-muted">{snippet}</span>}</span>
                  {item.attention && <span className="text-xs text-caution">Approval needed</span>}
                  {item.detail && !item.attention && <span className="max-w-1/3 wrap-anywhere text-right text-xs text-muted">{item.detail}</span>}
                  {item.time && <span className="w-7 shrink-0 text-right text-xs text-muted">{item.time}</span>}
                  {item.shortcut && <kbd className="ui-keycap bg-selected px-1.5 text-xs text-muted">{item.shortcut}</kbd>}
                  {pins.includes(item.id) && <PinIcon size={14} className="text-muted"/>}
                </CommandItem>;
              })}
            </CommandGroup>)}
          </CommandList>
          {!active && <div className="grid justify-items-center gap-2 py-8" role="status">
            <span>No matches in {scope === 'All' ? 'this workspace' : scope.toLowerCase()}</span>
            <Button variant="secondary" onClick={() => { if (scope === 'All') setQuery(''); setScope('All'); input.current?.focus(); }}>
              {scope === 'All' ? 'Clear search' : 'Search all'}
            </Button>
          </div>}
        </Command>
        <footer className="rule-t flex min-h-11 flex-wrap items-center justify-end gap-3 px-4 py-2 text-caption text-muted">
          {active && <>
            <BaseButton onClick={pin} className="mr-auto flex items-center gap-1.5 border-0 bg-transparent p-0 hover:text-ink">
              <PinIcon size={14}/>{pinned ? 'Unpin' : 'Pin'} <kbd className="ui-keycap">{mod}P</kbd>
            </BaseButton>
            <span className="flex items-center gap-1"><kbd className="ui-keycap">↑</kbd><kbd className="ui-keycap">↓</kbd> Navigate</span>
            <span className="flex items-center gap-1"><kbd className="ui-keycap">↵</kbd>{active.attention ? 'Review' : active.kind === 'Actions' ? 'Run' : 'Open'}</span>
          </>}
        </footer>
      </DialogContent>
    </Dialog>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock/>);
