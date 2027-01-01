// A utilitarian redesign of the whole app. A · Queue: threads by state beside one thread, its facts in a line.
// B · Ledger: one table of all work, and a details column. C · Bench: threads as tabs, conversation and work side by side.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, CommandMenu, ComposeIcon, DiffIcon, FolderIcon, IconButton, InfoIcon, Keycaps, ListIcon, MessageIcon, Notice, PaneTabs, PanelLeftCloseIcon, PanelLeftOpenIcon, PanelRightOpenIcon, PlugIcon, SearchIcon,
  Segments, SettingsIcon, StatusLabel } from '../../src';
import { changes, projects, threads as sampleThreads } from './data';
import type { Status, Thread } from './data';
import { Approval, Composer, Inspector, Lines, Log, rove, Settings, StartForm, statusNames, statusOrder, StatusIcon, Tools, WorkPane, WorkTable } from './parts';
import type { Sample, WorkTab } from './parts';
import './style.css';

const designs = [{ value: 'a', label: 'A · Queue' }, { value: 'b', label: 'B · Ledger' }, { value: 'c', label: 'C · Bench' }] as const;
const samples = [{ value: 'normal', label: 'Normal' }, { value: 'empty', label: 'Empty' }, { value: 'loading', label: 'Loading' }, { value: 'failed', label: 'Failed' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type Page = 'new' | 'work' | 'tools' | 'settings' | `thread:${string}`;
const indicators = { needs: 'attention', failed: 'failed', working: 'running', review: 'on', done: 'off' } as const;
const fixed = { new: 'New thread', work: 'All work', tools: 'Tools', settings: 'Settings' } as const;
const fixedIcons = { new: <ComposeIcon size={16} />, work: <ListIcon size={16} />, tools: <PlugIcon size={16} />, settings: <SettingsIcon size={16} /> };

function Yokai({ design, sample }: { design: Design; sample: Sample }) {
  const [items, setItems] = useState<Thread[]>(sample === 'empty' ? [] : sampleThreads);
  const [page, setPage] = useState<Page>(sample === 'empty' ? 'new' : design === 'b' ? 'work' : sample === 'failed' ? 'thread:flaky' : 'thread:codes');
  const [sent, setSent] = useState<Record<string, string[]>>({});
  const [scope, setScope] = useState('All projects');
  const [docked, setDocked] = useState(true);
  const [peek, setPeek] = useState(false);
  const [side, setSide] = useState<'none' | 'work' | 'details'>(design === 'b' && innerWidth >= 896 ? 'details' : 'none');
  // Narrowing the window shuts the side column, so it never covers an approval unasked.
  useEffect(() => {
    const narrow = matchMedia('(width < 56rem)');
    const shut = () => { if (narrow.matches) setSide('none'); };
    narrow.addEventListener('change', shut);
    return () => narrow.removeEventListener('change', shut);
  }, []);
  const [workTab, setWorkTab] = useState<WorkTab>('changes');
  const [file, setFile] = useState(changes[0]!.path);
  const [half, setHalf] = useState<'talk' | 'work'>('talk');
  const [tabs, setTabs] = useState<Page[]>(sample === 'empty' ? ['new'] : ['work', 'thread:codes', 'thread:flaky', 'thread:export']);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState('');
  const [offline, setOffline] = useState(sample === 'failed');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const thread = page.startsWith('thread:') ? items.find((item) => `thread:${item.id}` === page) : undefined;
  const open = (next: Page) => { setPage(next); setPeek(false); setHalf('talk'); setTabs((old) => old.includes(next) ? old : [...old, next]); };
  const set = (id: string, status: Status, note: string) => setItems((old) => old.map((item) => item.id === id ? { ...item, status, note, updated: 'Now' } : item));
  const work = (id: string, note: string, after = 'Checks passed') => { set(id, 'working', note); timers.current.push(setTimeout(() => setItems((old) => old.map((item) => item.id === id && item.status === 'working' ? { ...item, status: 'review', note: after } : item)), 2500)); };
  const start = (title: string, project: string, agent: string) => {
    const id = `new-${items.length}`;
    setItems((old) => [{ id, title, project, agent, branch: 'yokai/new-thread', status: 'working', note: 'Reading the project', added: 0, removed: 0, updated: 'Now', used: 2 }, ...old]);
    work(id, 'Reading the project');
    open(`thread:${id}`);
  };
  const showFile = (path: string) => { setFile(path); setWorkTab('changes'); setSide('work'); };
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea');
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') { event.preventDefault(); setSearch(true); }
      else if ((event.metaKey || event.ctrlKey) && (event.key === 'n' || event.key === ',')) { event.preventDefault(); open(event.key === 'n' ? 'new' : 'settings'); }
      else if (event.key === '/' && !typing) { const field = document.querySelector<HTMLInputElement>('.app input[type=search]'); if (field) { event.preventDefault(); field.focus(); } }
      else if (thread?.id === 'codes' && thread.status === 'needs' && !typing && !search) {
        if (event.key === 'Escape') set('codes', 'review', 'Denied');
        else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) work('codes', 'Running pnpm db:migrate');
      }
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  });

  const conversation = thread && <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="min-h-0 flex-1 overflow-y-auto"><Log key={thread.id} thread={thread} sent={sent[thread.id] ?? []} sample={sample} onRetry={() => work(thread.id, 'Starting again')} /></div>
    {thread.status === 'needs' && sample !== 'loading' ? <Approval thread={thread} onAnswer={(allow) => thread.id === 'codes' && !allow ? set('codes', 'review', 'Denied') : work(thread.id, thread.id === 'codes' ? 'Running pnpm db:migrate' : 'Editing round.ts')} />
      : <Composer key={thread.id} working={thread.status === 'working'} onStop={() => set(thread.id, 'done', 'Stopped')} onSend={(text) => { setSent((old) => ({ ...old, [thread.id]: [...old[thread.id] ?? [], text] })); work(thread.id, 'Reading your message'); }} />}
  </div>;
  const scoped = items.filter((item) => scope === 'All projects' || item.project === scope);
  const pane = (title: string, content: ReactNode) => <div className="min-h-0 flex-1 overflow-y-auto"><h1 className="sr-only">{title}</h1>{content}</div>;
  const newThread = <div className="mx-auto w-full max-w-3xl p-4 @3xl:p-8"><StartForm onStart={start} /></div>;
  const body = thread ? conversation : page === 'work' ? pane('All work', <WorkTable items={scoped} onOpen={(id) => open(`thread:${id}`)} sample={sample} />)
    : page === 'tools' ? pane('Tools', <Tools sample={sample} />) : page === 'settings' ? pane('Settings', <Settings />) : pane('New thread', newThread);

  const nav = (to: Exclude<Page, `thread:${string}`>, keys?: string) => <button type="button" data-row="" className="app-row" aria-current={page === to ? 'page' : undefined} onClick={() => open(to)}><span className="text-muted">{fixedIcons[to]}</span><span className="flex-1">{fixed[to]}</span>{keys && <Keycaps keys={keys} />}</button>;
  const sidebar = design !== 'c' && <aside aria-label="Sidebar" data-docked={docked} data-peek={peek} className="app-side flex w-66 shrink-0 flex-col border-0 border-e border-solid border-line bg-sidebar">
    <div className="rule-b flex h-toolbar shrink-0 items-center justify-between ps-4 pe-2"><span className="text-ui font-semibold">Yokai</span><IconButton label="Hide sidebar" onClick={() => { setDocked(false); setPeek(false); }}><PanelLeftCloseIcon size={16} /></IconButton></div>
    <nav aria-label="Yokai" className="flex min-h-0 flex-1 flex-col" onKeyDown={rove}>
      <div className="rule-b py-2">{nav('new', '⌘N')}<button type="button" data-row="" className="app-row" onClick={() => setSearch(true)}><SearchIcon size={16} className="text-muted" /><span className="flex-1">Search</span><Keycaps keys="⌘K" /></button>{design === 'a' && nav('work')}</div>
      <div className="min-h-0 flex-1 overflow-y-auto py-2">
        {design === 'a' ? sample === 'loading' ? <p className="m-0 px-4 text-xs text-muted">Loading threads</p> : !items.length ? <p className="m-0 px-4 py-1 text-xs text-muted">No threads yet</p> : statusOrder.map((status) => {
          const group = items.filter((item) => item.status === status);
          return group.length > 0 && <section key={status} className="mb-2"><h2 className="ui-group-label m-0 flex min-h-control items-center justify-between px-4"><span>{statusNames[status]}</span><span className="tabular-nums">{group.length}</span></h2>
            {group.map((item) => <button key={item.id} type="button" data-row="" className="app-row" title={item.title} aria-current={thread === item ? 'page' : undefined} onClick={() => open(`thread:${item.id}`)}><StatusIcon status={status} /><span className="min-w-0 flex-1 truncate">{item.title}</span><span className="shrink-0 text-caption text-subtle tabular-nums">{item.updated}</span></button>)}</section>;
        }) : <><h2 className="ui-group-label m-0 flex min-h-control items-center px-4">Projects</h2>{['All projects', ...projects].map((name) => <button key={name} type="button" data-row="" className="app-row" aria-current={page === 'work' && scope === name ? 'page' : undefined} onClick={() => { setScope(name); open('work'); }}>
          {name === 'All projects' ? <ListIcon size={16} className="text-muted" /> : <FolderIcon size={16} className="text-muted" />}<span className="flex-1">{name}</span><span className="text-caption text-subtle tabular-nums">{items.filter((item) => name === 'All projects' || item.project === name).length}</span></button>)}
          {thread && <><h2 className="ui-group-label m-0 mt-2 flex min-h-control items-center px-4">{thread.project}</h2>{items.filter((item) => item.project === thread.project).map((item) => <button key={item.id} type="button" data-row="" title={item.title} className="app-row" aria-current={thread === item ? 'page' : undefined} onClick={() => open(`thread:${item.id}`)}><StatusIcon status={item.status} /><span className="min-w-0 flex-1 truncate">{item.title}</span></button>)}</>}</>}
      </div>
      <div className="rule-t py-2">{nav('tools')}{nav('settings', '⌘,')}</div>
    </nav>
  </aside>;

  const fact = (label: string, value: ReactNode) => <div><dt className="text-subtle">{label}</dt><dd className="m-0">{value}</dd></div>;
  const facts = thread && <dl className="facts shrink-0 text-caption">{fact('Branch', <span className="font-mono wrap-anywhere">{thread.branch}</span>)}{fact('Changes', thread.added ? <button type="button" aria-label={`Open changes, ${thread.added} added, ${thread.removed} removed`} className="flex min-h-control items-center border-0 bg-transparent p-0 hover:underline" onClick={() => { setWorkTab('changes'); setSide('work'); setHalf('work'); }}><Lines added={thread.added} removed={thread.removed} /></button> : 'None')}{fact('Agent', thread.agent)}{fact('Access', 'Ask')}{fact('Context', `${thread.used}%`)}</dl>;
  const fault = offline && <Notice form="strip" title="GitHub is offline." actions={<Button variant="secondary" onClick={() => setOffline(false)}>Retry</Button>}>Pull requests and checks may be out of date.</Notice>;
  const titles = new Map<string, { id: string; title: string; icon: ReactNode; detail?: string }[]>();
  const match = (text: string) => text.toLowerCase().includes(query.toLowerCase());
  const found = items.filter((item) => match(item.title)).map((item) => ({ id: `thread:${item.id}`, title: item.title, icon: item.status === 'done' ? <MessageIcon size={16} /> : <StatusIcon status={item.status} />, detail: item.project }));
  const pages = (['new', 'work', 'tools', 'settings'] as const).filter((id) => match(fixed[id])).map((id) => ({ id, title: fixed[id], icon: fixedIcons[id] }));
  if (found.length) titles.set('Threads', found);
  if (pages.length) titles.set('Go to', pages);
  const palette = <CommandMenu open={search} onOpenChange={setSearch} groups={titles} onSelect={(id) => open(id as Page)} query={query} onQueryChange={setQuery} label="Search threads and pages" empty="Nothing found" />;

  if (design === 'c') return <div className="app relative flex h-full min-w-0 flex-col overflow-hidden bg-canvas">
    <div className="min-h-0 flex-1"><PaneTabs<Page> label="Open" value={page} onChange={open} tabs={tabs.map((value) => {
      const item = items.find((one) => `thread:${one.id}` === value);
      const label = item ? item.title : fixed[value as keyof typeof fixed] ?? 'Thread';
      return { value, label: label.length > 36 ? `${label.slice(0, 35).trimEnd()}…` : label, panel: 'page', icon: item ? item.status === 'done' ? <MessageIcon size={16} /> : <StatusIcon status={item.status} /> : fixedIcons[value as keyof typeof fixed],
        content: <div className="flex h-full flex-col">{fault}{thread ? <><div className="narrow-only rule-b p-2"><Segments<"talk" | "work"> label="View" value={half} options={[{ value: 'talk', label: 'Conversation' }, { value: 'work', label: 'Work' }]} onChange={setHalf} /></div>
          <div data-view={half} className="bench grid min-h-0 flex-1 grid-cols-2"><div data-half="talk" className="flex min-h-0 min-w-0 flex-col border-0 border-e border-solid border-line">{conversation}</div><div data-half="work" className="flex min-h-0 min-w-0"><WorkPane thread={thread} tab={workTab} onTab={setWorkTab} file={file} onFile={setFile} /></div></div></> : body}</div> };
    })} onClose={(value) => { const rest = tabs.filter((tab) => tab !== value); const next = rest.length ? rest : ['work' as const]; setTabs(next); if (page === value) setPage(next[Math.max(0, tabs.indexOf(value) - 1)] ?? next[0]!); }}
      additions={(['new', 'work', 'tools', 'settings'] as const).map((value) => ({ value, label: fixed[value], icon: fixedIcons[value] }))} onAdd={open} actions={<IconButton label="Search" shortcut="⌘K" onClick={() => setSearch(true)}><SearchIcon size={16} /></IconButton>} /></div>
    <footer className="rule-t flex shrink-0 flex-wrap items-center bg-sidebar text-caption">{thread ? <><span className="flex min-h-control items-center ps-4"><StatusLabel indicator={indicators[thread.status]}>{statusNames[thread.status]}</StatusLabel></span>{facts}</> : <span className="flex min-h-control items-center gap-4 px-4 text-muted">{statusOrder.slice(0, 4).map((status) => <span key={status}>{statusNames[status]} {items.filter((item) => item.status === status).length}</span>)}</span>}</footer>
    {palette}
  </div>;

  return <div className="app relative flex h-full min-w-0 overflow-hidden bg-canvas">
    {sidebar}{peek && <button type="button" aria-label="Close sidebar" className="side-scrim" onClick={() => setPeek(false)} />}
    <main className="flex min-w-0 flex-1 flex-col">
      <header className="rule-b flex h-toolbar shrink-0 items-center gap-2 px-2">
        <span className={docked ? 'narrow-only' : ''}><IconButton label="Show sidebar" onClick={() => { setDocked(true); setPeek(true); }}><PanelLeftOpenIcon size={16} /></IconButton></span>
        <h1 className="m-0 min-w-0 flex-1 truncate ps-2 text-ui font-semibold">{thread ? <><span className="font-normal text-muted">{thread.project} / </span>{thread.title}</> : page === 'work' ? scope === 'All projects' ? 'All work' : scope : fixed[page as keyof typeof fixed]}</h1>
        {thread && <><StatusLabel tint indicator={indicators[thread.status]}>{statusNames[thread.status]}</StatusLabel>
          {design === 'b' && <IconButton label="Details" aria-pressed={side === 'details'} onClick={() => setSide(side === 'details' ? 'none' : 'details')}><InfoIcon size={16} /></IconButton>}
          <IconButton label="Changes" aria-pressed={side === 'work'} onClick={() => setSide(side === 'work' ? 'none' : 'work')}>{design === 'a' ? <PanelRightOpenIcon size={16} /> : <DiffIcon size={16} />}</IconButton></>}
        {page === 'tools' && <Button variant="secondary">Add server</Button>}
      </header>
      {design === 'a' && facts && <div className="rule-b bg-sidebar">{facts}</div>}
      {fault}{body}
    </main>
    {thread && side !== 'none' && <aside aria-label={side === 'work' ? 'Work' : 'Details'} className={`app-work flex shrink-0 border-0 border-s border-solid border-line ${side === 'work' ? 'w-[min(34rem,42cqw)]' : 'w-76'}`}>
      {side === 'work' ? <WorkPane thread={thread} tab={workTab} onTab={setWorkTab} file={file} onFile={setFile} onClose={() => setSide(design === 'b' ? 'details' : 'none')} /> : <Inspector thread={thread} onFile={showFile} onClose={() => setSide('none')} />}</aside>}
    {palette}
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [sample, setSample] = useState<Sample>('normal');
  const [theme, setTheme] = useState<'dark' | 'light'>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <div className="rule-b flex flex-wrap items-center gap-2 bg-panel px-4 py-2">
      <Segments<Design> label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments<Sample> label="State" value={sample} options={samples} onChange={setSample} />
      <span className="ms-auto"><Segments<'dark' | 'light'> label="Theme" value={theme} options={themes} onChange={setTheme} /></span>
    </div>
    <Yokai key={design + sample} design={design} sample={sample} />
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
