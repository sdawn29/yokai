import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowDownIcon, ArrowUpIcon, BaseButton, BlocksIcon, Button, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon,
  CircleDashedIcon, ComposeIcon, createToaster, EllipsisIcon, FileTextIcon, FolderIcon, HouseIcon, HoverCard, HoverCardContent,
  HoverCardTrigger, Modal, PencilIcon, PlusIcon, Select, TextareaField, TextField, TrashIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, SearchField, SegmentedControl, SegmentedControlItem, SettingsIcon,
  SlidersIcon, Toast, ToastClose, ToastRegion, ToastTitle, Tooltip, WrenchIcon, XIcon,
} from '../../src';
import './style.css';

type Status = 'needs' | 'failed' | 'running' | 'unread';
type Thread = { id: string; title: string; project: string; status?: Status; age: string; agent: string; last: string; ask?: string; pinned?: boolean; archived?: boolean };
const sample: Thread[] = [
  { id: '1', project: 'yokai', title: 'Redesign the left sidebar', status: 'running', age: 'now', agent: 'Claude Code', last: 'Building the peek variation and checking it in the browser.' },
  { id: '2', project: 'yokai', title: 'Show approvals as readable requests', status: 'needs', age: '4m', agent: 'Codex', last: 'The card is ready. I want to run the tests before finishing.', ask: 'Run pnpm test' },
  { id: '3', project: 'yokai', title: 'Add Cursor over ACP', age: '2h', agent: 'Cursor', last: 'Cursor now connects over ACP.', pinned: true },
  { id: '4', project: 'ui-sdk', title: 'Fix resizable handle focus ring', status: 'failed', age: '35m', agent: 'Grok Build', last: 'The agent process exited before the turn ended.' },
  { id: '5', project: 'ui-sdk', title: 'Tree keyboard navigation', age: '3d', agent: 'Codex', last: 'Arrow keys, Home and End now move through the tree.' },
  { id: '6', project: 'website', title: 'Draft the launch page', status: 'running', age: '1m', agent: 'Claude Code', last: 'Writing three headline options.' },
  { id: '7', project: 'website', title: 'Pick a font pairing', age: '2d', agent: 'Ollama', last: 'Two pairings compared.' },
];
const statuses = {
  needs: { label: 'Needs you', color: 'text-caution', mark: '▲' as ReactNode },
  failed: { label: 'Failed', color: 'text-danger', mark: '✕' as ReactNode },
  running: { label: 'Running', color: 'text-info', mark: <CircleDashedIcon size={12} /> as ReactNode },
  unread: { label: 'Finished, not read', color: 'text-ink', mark: '●' as ReactNode },
};
const projects = ['yokai', 'ui-sdk', 'website'];
const agents = ['Claude Code', 'Codex', 'Cursor', 'Grok Build'];
const widths = { narrow: 'w-56', regular: 'w-64', wide: 'w-80' };
const otherSections = {
  ext: { title: 'Extensions', rows: [['Installed', ''], ['Hello Yokai', 'On'], ['GitHub review', 'Off']] },
  tools: { title: 'Tools', rows: [['Echo', ''], ['Word count', '']] },
  settings: { title: 'Settings', rows: [['General', ''], ['Appearance', ''], ['Shortcuts', ''], ['Providers', '1 update'], ['Permissions', '']] },
};
type Section = 'home' | keyof typeof otherSections;
type Dialog = { kind: 'new'; project: string } | { kind: 'reply' | 'rename' | 'delete'; id: string };
const isWaiting = (thread: Thread) => thread.status === 'needs' || thread.status === 'failed';
const toaster = createToaster({ duration: 8000 });

function Mark({ status }: { status?: Status }) {
  if (!status) return null;
  const { mark, color, label } = statuses[status];
  return <span role="img" aria-label={label} className={`grid place-items-center text-xs ${color}`}>{mark}</span>;
}
function Icon({ label, shortcut, current, children, onClick }: { label: string; shortcut?: string; current?: boolean; children: ReactNode; onClick?: () => void }) {
  return <Tooltip text={label} shortcut={shortcut} side="bottom"><BaseButton type="button" className="icon" aria-label={label} aria-current={current ? 'page' : undefined} onClick={onClick}>{children}</BaseButton></Tooltip>;
}
const Lights = () => <span className="lights" aria-hidden="true"><i /><i /><i /></span>;

type Trigger = 'edge' | 'button' | 'keys';

function App() {
  const [threads, setThreads] = useState(sample);
  const [current, setCurrent] = useState('1');
  const [docked, setDocked] = useState(false);
  const [peek, setPeek] = useState<'pointer' | 'keys'>();
  const [trigger, setTrigger] = useState<Trigger>('edge');
  const [alerts, setAlerts] = useState(true);
  const [by, setBy] = useState('project');
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [switcher, setSwitcher] = useState(false);
  const [section, setSection] = useState<Section>('home');
  const [width, setWidth] = useState<keyof typeof widths>('regular');
  const [quiet, setQuiet] = useState(false);
  const [events, setEvents] = useState<{ id: string; text: string }[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [text, setText] = useState('');
  const [agent, setAgent] = useState(agents[0]!);
  const [narrow, setNarrow] = useState(false);
  const [light, setLight] = useState(false);
  const [queued, setQueued] = useState<Record<string, string>>({});
  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);
  const timer = useRef<number>(undefined);
  const panel = useRef<HTMLDivElement>(null);

  const live = threads.filter((thread) => !thread.archived);
  const waiting = live.filter(isWaiting);
  const running = live.filter((thread) => thread.status === 'running');
  const selected = threads.find((thread) => thread.id === current);
  const change = (id: string, patch: Partial<Thread>) => setThreads((list) => list.map((item) => item.id === id ? { ...item, ...patch } : item));

  const stop = () => window.clearTimeout(timer.current);
  const close = () => { stop(); setPeek(undefined); setQuery(''); };
  const enter = (from: Trigger) => {
    stop();
    if ((docked && !narrow) || peek || trigger === 'keys' || (from === 'edge' && trigger !== 'edge')) return;
    timer.current = window.setTimeout(() => setPeek('pointer'), 120);
  };
  const leave = () => {
    stop();
    // An open menu or preview keeps the column there, as does a peek opened from the keyboard.
    if (peek === 'keys') return;
    timer.current = window.setTimeout(() => { if (!panel.current?.querySelector('[data-open]')) close(); }, 320);
  };
  const pick = (id: string) => {
    setCurrent(id);
    if (threads.find((thread) => thread.id === id)?.status === 'unread') change(id, { status: undefined });
    setSwitcher(false);
    setSection('home');
    close();
  };

  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'b') {
        event.preventDefault();
        if (event.shiftKey && !docked) setPeek((value) => value ? undefined : 'keys');
        else { setDocked((value) => !value); close(); }
      } else if (mod && key === 'e') { event.preventDefault(); close(); setSwitcher(true); }
      else if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [docked]);

  function simulate(kind: 'needs' | 'unread') {
    const target = live.find((thread) => thread.status === 'running') ?? live.find((thread) => !thread.status);
    if (!target) return;
    const next = queued[target.id];
    change(target.id, { status: kind === 'unread' && next ? 'running' : kind, age: 'now', ...(kind === 'needs' ? { ask: 'Edit src/launch.tsx' } : next ? { last: `Following up: ${next}` } : {}) });
    if (kind === 'unread' && next) setQueued((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== target.id)));
    const message = `${target.title} ${kind === 'needs' ? 'needs you' : 'finished'}`;
    setEvents((list) => [{ id: target.id, text: message }, ...list].slice(0, 4));
    if (alerts && !quiet && !docked) toaster(message, { data: target.id });
  }

  const openDialog = (next: Dialog, value = '') => { setText(value); setDialog(next); close(); };
  function submit() {
    if (!dialog) return;
    const value = text.trim();
    if (dialog.kind === 'new') {
      if (!value) return;
      setThreads((list) => [{ id: `n${list.length}`, project: dialog.project, title: value.slice(0, 60), status: 'running', age: 'now', agent, last: 'Starting…' }, ...list]);
      toaster(`Started in ${dialog.project}`, { data: `n${threads.length}` });
    } else if (dialog.kind === 'delete') {
      setThreads((list) => list.filter((item) => item.id !== dialog.id));
      setEvents((list) => list.filter((item) => item.id !== dialog.id));
      if (current === dialog.id) setCurrent('');
    } else {
      if (!value) return;
      const thread = threads.find((item) => item.id === dialog.id)!;
      if (dialog.kind === 'rename') change(dialog.id, { title: value });
      else if (thread.status === 'running') setQueued((all) => ({ ...all, [dialog.id]: value }));
      else change(dialog.id, { status: 'running', age: 'now', last: `Following up: ${value}` });
    }
    setDialog(undefined);
  }

  function arrows(event: KeyboardEvent<HTMLElement>) {
    if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || (event.target as HTMLElement).closest('[role="menu"]')) return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('input[type="search"], [data-row]')];
    const at = stops.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    stops[(at + (event.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length]?.focus();
  }

  function row(thread: Thread, meta: string) {
    return <div className="item" key={thread.id}>
      <HoverCard delay={450} closeDelay={160}>
        <HoverCardTrigger render={<BaseButton type="button" data-row="" className="row" aria-current={thread.id === current ? 'page' : undefined} onClick={() => pick(thread.id)}>
          <span className="lead"><Mark status={thread.status} /></span>
          <span className={`grow-title ${thread.status ? 'text-ink' : ''}`}>{thread.title}</span>
          <span className="meta item-end max-w-20 truncate">{meta}</span>
        </BaseButton>} />
        <HoverCardContent>
          <div className="px-3 py-2 text-xs">
            <p className="m-0 font-semibold wrap-anywhere">{thread.title}</p>
            <p className="m-0 mt-0.5 text-subtle">{thread.agent} · {thread.project} · main</p>
            <p className="m-0 mt-2 text-muted">{thread.last}</p>
            {queued[thread.id] && <p className="rule-t m-0 mt-2 pt-1.5 text-subtle">Queued: {queued[thread.id]}</p>}
            {thread.status === 'needs' && thread.ask && <p className="m-0 mt-2 rounded-control bg-inset px-2 py-1.5 font-mono">{thread.ask}</p>}
            <Button className="mt-2 h-6! px-2!" onClick={() => pick(thread.id)}>{thread.status === 'needs' ? 'Review in thread' : 'Open'}</Button>
            {thread.status !== 'needs' && <Button className="ms-1 mt-2 h-6! px-2!" onClick={() => openDialog({ kind: 'reply', id: thread.id })}>Follow up</Button>}
          </div>
        </HoverCardContent>
      </HoverCard>
      <span className="item-action">
        <ActionMenu label={`Actions for ${thread.title}`} trigger={<EllipsisIcon size={15} />} onAction={(value) => {
          if (value === 'reply') openDialog({ kind: 'reply', id: thread.id });
          if (value === 'rename') openDialog({ kind: 'rename', id: thread.id }, thread.title);
          if (value === 'delete') openDialog({ kind: 'delete', id: thread.id });
          if (value === 'pin') change(thread.id, { pinned: !thread.pinned });
          if (value === 'unread') change(thread.id, { status: 'unread' });
          if (value === 'archive') { change(thread.id, { archived: true }); toaster(`Archived ${thread.title}`, { data: `undo:${thread.id}` }); }
        }} items={[
          { value: 'reply', label: 'Send follow-up…', icon: <ComposeIcon size={15} />, disabled: thread.status === 'needs', detail: thread.status === 'needs' ? 'Answer the request first' : undefined },
          { value: 'rename', label: 'Rename…', icon: <PencilIcon size={15} /> },
          { value: 'pin', label: thread.pinned ? 'Unpin' : 'Pin', icon: <ArrowUpIcon size={15} /> },
          { value: 'unread', label: 'Mark unread', icon: <FileTextIcon size={15} /> },
          { value: 'archive', label: 'Archive', icon: <ArrowDownIcon size={15} />, separated: true, disabled: thread.status === 'running' || thread.status === 'needs' },
          { value: 'delete', label: 'Delete…', icon: <TrashIcon size={15} />, danger: true, disabled: thread.status === 'running' },
        ]} />
      </span>
    </div>;
  }
  const group = (name: string, items: Thread[], meta: (thread: Thread) => string) => items.length === 0 ? null
    : <div className="group" key={name}><div className="label">{name}<span className="pe-2 font-normal">{items.length}</span></div>{items.map((thread) => row(thread, meta(thread)))}</div>;

  const found = live.filter((thread) => `${thread.title} ${thread.project}`.toLowerCase().includes(query.toLowerCase()));
  const names = [...new Set([...projects, ...live.map((thread) => thread.project)])];
  const rest = live.filter((thread) => !isWaiting(thread) && !thread.pinned);

  const column = <div className={`side ${widths[width]}`} onKeyDown={arrows}>
    {docked && <div className="bar"><Lights /><Icon label="Hide sidebar" shortcut="⌘B" onClick={() => setDocked(false)}><PanelLeftCloseIcon size={16} /></Icon><span className="flex-1" />
      <Icon label="Back"><ChevronLeftIcon size={16} /></Icon><Icon label="Forward"><ChevronRightIcon size={16} /></Icon></div>}
    {section !== 'home' ? <>
      <div className="flex shrink-0 items-center gap-1 p-2"><Icon label="Back to threads" onClick={() => setSection('home')}><ChevronLeftIcon size={16} /></Icon><strong className="grow-title">{otherSections[section].title}</strong></div>
      <div className="scroll"><div className="group">{otherSections[section].rows.map(([name, state]) => <BaseButton key={name} type="button" data-row="" className="row"><span className="grow-title">{name}</span><span className="meta">{state}</span></BaseButton>)}</div></div>
    </> : <>
    <div className="flex shrink-0 items-center gap-1 p-2">
      <SearchField label="Jump to thread" autoFocus={peek === 'keys'} value={query} onValueChange={setQuery}
        onKeyDown={(event) => { if (event.key === 'Enter' && found[0]) pick(found[0].id); }} />
      {!docked && <Icon label="Keep sidebar open" shortcut="⌘B" onClick={() => { setDocked(true); close(); }}><PanelLeftOpenIcon size={16} /></Icon>}
    </div>
    <div className="flex shrink-0 items-center justify-between px-2 pb-2">
      <SegmentedControl aria-label="Group threads" value={by} onValueChange={(value) => setBy(String(value))}>
        <SegmentedControlItem value="project">Projects</SegmentedControlItem><SegmentedControlItem value="recent">Recent</SegmentedControlItem>
      </SegmentedControl>
      <ActionMenu label="Sidebar options" hint="Sidebar options" trigger={<SlidersIcon size={15} />} onAction={(value) => { if (value === 'alerts') setAlerts(!alerts); if (value === 'quiet') setQuiet(!quiet); if (value === 'collapse') setClosed(closed.length ? [] : names); }} items={[
        { value: 'peek', label: 'Peek', icon: <PanelLeftOpenIcon size={15} />, choices: { value: trigger, onChoose: (value) => setTrigger(value as Trigger), options: [
          { value: 'edge', label: 'Edge and button', icon: <PanelLeftOpenIcon size={15} />, tone: 'neutral' },
          { value: 'button', label: 'Button only', icon: <PanelLeftOpenIcon size={15} />, tone: 'neutral' },
          { value: 'keys', label: 'Keyboard only', icon: <PanelLeftOpenIcon size={15} />, tone: 'neutral' },
        ] } },
        { value: 'width', label: 'Width', icon: <SlidersIcon size={15} />, choices: { value: width, onChoose: (value) => setWidth(value as keyof typeof widths), options: (['narrow', 'regular', 'wide'] as const).map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1), icon: <SlidersIcon size={15} />, tone: 'neutral' as const })) } },
        { value: 'collapse', label: closed.length ? 'Expand all projects' : 'Collapse all projects', icon: <FolderIcon size={15} /> },
        { value: 'alerts', label: 'Alerts while hidden', checked: alerts, separated: true },
        { value: 'quiet', label: 'Do not disturb', checked: quiet },
      ]} />
    </div>
    <div className="scroll">
      {live.length === 0 ? <div className="group px-3 py-3 text-xs text-muted"><p className="m-0 mb-2">No threads yet.</p><Button onClick={() => openDialog({ kind: 'new', project: projects[0]! })}><PlusIcon size={14} />Start a thread</Button></div>
        : query ? <div className="group">{found.length ? found.map((thread) => row(thread, thread.project)) : <p className="m-0 px-3 py-2 text-xs text-subtle">No threads match.</p>}</div>
        : by === 'recent' ? <div className="group">{live.map((thread) => row(thread, thread.age))}</div>
          : <>
            {group('Needs you', waiting, (thread) => thread.project)}
            {group('Pinned', live.filter((thread) => thread.pinned && !isWaiting(thread)), (thread) => thread.project)}
            {names.map((name) => {
              const all = live.filter((thread) => thread.project === name);
              const items = rest.filter((thread) => thread.project === name);
              const shut = closed.includes(name);
              const top = (['needs', 'failed', 'running', 'unread'] as const).find((status) => all.some((thread) => thread.status === status));
              return <div className="group" key={name}>
                <div className="item"><BaseButton type="button" data-row="" className="row" aria-expanded={!shut} onClick={() => setClosed(shut ? closed.filter((item) => item !== name) : [...closed, name])}>
                  <span className="lead">{shut ? <ChevronRightIcon size={13} /> : <ChevronDownIcon size={13} />}</span><span className="grow-title font-semibold text-ink">{name}</span>{shut && <Mark status={top} />}
                </BaseButton><span className="item-action"><Icon label={`New thread in ${name}`} onClick={() => openDialog({ kind: 'new', project: name })}><PlusIcon size={14} /></Icon></span></div>
                {!shut && items.map((thread) => row(thread, thread.age))}
              </div>;
            })}
          </>}
    </div>
    </>}
    <div className="bar rule-t"><Icon label="New thread" shortcut="⌘N" onClick={() => openDialog({ kind: 'new', project: selected?.project ?? projects[0]! })}><ComposeIcon size={16} /></Icon><span className="flex-1" />
      {([['home', 'Home', HouseIcon], ['ext', 'Extensions', BlocksIcon], ['tools', 'Tools', WrenchIcon], ['settings', 'Settings', SettingsIcon]] as const).map(([id, name, Glyph]) => <Icon key={id} label={name} current={section === id} onClick={() => setSection(id)}><Glyph size={16} /></Icon>)}</div>
  </div>;

  const active = [...waiting, ...running, ...live.filter((thread) => thread.status === 'unread')];
  const urgent = waiting.length ? 'text-caution' : 'text-ink';
  const count = waiting.length || live.filter((thread) => thread.status === 'unread').length;

  return <div className="flex h-dvh flex-col">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-2 bg-inset px-3 py-2"><strong className="me-2">Hidden with peek</strong>
      <span className="text-xs text-muted">Try:</span>
      <Button onClick={() => simulate('needs')}>An agent needs you</Button><Button onClick={() => simulate('unread')}>A turn finishes</Button>
      <Button onClick={() => { setDocked(false); setPeek('keys'); }}>Peek by keyboard</Button><Button onClick={() => setSwitcher(true)}>Recent switcher</Button>
      <Button onClick={() => { setThreads([]); setCurrent(''); setEvents([]); }}>Empty</Button>
      <Button onClick={() => setNarrow(!narrow)}>{narrow ? 'Wide window' : 'Narrow window'}</Button><Button onClick={() => setLight(!light)}>{light ? 'Dark' : 'Light'}</Button>
      <Button onClick={() => location.reload()}>Reset</Button>
    </header>
    <div className={`relative flex min-h-0 flex-1 bg-canvas ${narrow ? 'mx-auto w-[38rem] max-w-full' : ''}`}>
      {docked && !narrow && <div className="flex min-h-0" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>{column}</div>}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="bar">
          {(!docked || narrow) && <><Lights /><span className="relative" onPointerEnter={() => enter('button')} onPointerLeave={leave}>
            <Icon label="Keep sidebar open" shortcut="⌘B" onClick={() => { setDocked(true); close(); }}><PanelLeftOpenIcon size={16} /></Icon>
            {count > 0 && <span aria-hidden="true" className={`badge ${urgent}`}>{count}</span>}</span>
            <Icon label="New thread" shortcut="⌘N" onClick={() => openDialog({ kind: 'new', project: selected?.project ?? projects[0]! })}><ComposeIcon size={16} /></Icon></>}
          <span className="ms-2 flex min-w-0 items-center gap-1.5"><span className="shrink-0 text-subtle">{selected?.project ?? 'No project'}</span><ChevronRightIcon size={13} className="shrink-0 text-subtle" /><span className="truncate font-semibold">{selected?.title ?? 'New thread'}</span></span>
          <span className="flex-1" />
          {(active.length > 0 || events.length > 0) && <ActionMenu label={`${waiting.length} need you, ${running.length} running`} onAction={(value) => pick(value.split(':').pop()!)}
            trigger={<span className="flex items-center gap-2 text-xs"><span className="text-caution">▲ {waiting.length}</span><span className="flex items-center gap-1 text-info"><CircleDashedIcon size={12} />{running.length}</span><ChevronDownIcon size={12} /></span>}
            items={[...active.map((thread) => ({ value: thread.id, label: thread.title, detail: `${thread.project} · ${statuses[thread.status!].label}`, icon: <Mark status={thread.status} /> })),
              ...events.map((event, index) => ({ value: `event${index}:${event.id}`, label: event.text, detail: 'While you were away', separated: index === 0 }))]} />}
        </div>
        <div className="grid flex-1 place-content-center p-6 text-xs text-muted">
          <h2 className="m-0 mb-2 text-sm font-semibold text-ink">{selected?.status ? statuses[selected.status].label : 'Thread workspace'}</h2>
          <ul className="m-0 grid max-w-md gap-1.5 ps-4">
            <li>Point at the sidebar button or the left edge to peek.</li><li>⌘⇧B peeks with the cursor in Jump to thread; type, then Enter.</li>
            <li>⌘B keeps the sidebar open. Escape shuts a peek.</li><li>⌘E switches between recent threads.</li><li>Hover a row to read the last reply without opening it.</li>
          </ul>
        </div>
      </main>
      {(!docked || narrow) && <div aria-hidden="true" className="absolute bottom-0 start-0 top-11 w-2" onPointerEnter={() => enter('edge')} onPointerLeave={leave} />}
      {(!docked || narrow) && peek && <div ref={panel} className="peek" role="region" aria-label="Sidebar peek" onPointerEnter={stop} onPointerLeave={leave}>{column}</div>}
      <ToastRegion toaster={toaster} side="bottom" align="end" expanded shortcut={null} className="alerts">
        {(item) => {
          const data = String(item.data);
          const undo = data.startsWith('undo:');
          return <Toast className="ui-overlay-surface flex-nowrap items-center gap-2 rounded-surface px-3 py-2 text-xs shadow-overlay">
            <ToastTitle className="min-w-0 flex-1 truncate font-normal" />
            <Button className="h-6! px-2!" onClick={() => { if (undo) change(data.slice(5), { archived: false }); else pick(data); toaster.dismiss(item.id); }}>{undo ? 'Undo' : 'Open'}</Button>
            <ToastClose aria-label="Dismiss" className="icon"><XIcon size={13} /></ToastClose>
          </Toast>;
        }}
      </ToastRegion>
    </div>
    <Modal open={Boolean(dialog)} onOpenChange={() => setDialog(undefined)} title={dialog?.kind === 'new' ? 'New thread' : dialog?.kind === 'reply' ? 'Send follow-up' : dialog?.kind === 'rename' ? 'Rename thread' : 'Delete thread?'}>
      <form className="mt-3 grid gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        {dialog?.kind === 'new' && <><div className="flex gap-2"><Select label="Project" variant="filled" value={dialog.project} items={projects.map((value) => ({ value, label: value }))} onValueChange={(project) => setDialog({ kind: 'new', project })} />
          <Select label="Agent" variant="filled" value={agent} items={agents.map((value) => ({ value, label: value }))} onValueChange={setAgent} /></div>
          <TextareaField autoFocus label="What should it do?" rows={3} value={text} onChange={(event) => setText(event.currentTarget.value)} /></>}
        {dialog?.kind === 'reply' && <TextareaField autoFocus label="Message" rows={3} value={text} onChange={(event) => setText(event.currentTarget.value)} />}
        {dialog?.kind === 'rename' && <TextField autoFocus label="Title" value={text} onChange={(event) => setText(event.currentTarget.value)} />}
        {dialog?.kind === 'delete' && <p className="m-0 text-ui text-muted">The thread and its transcript are removed. This cannot be undone.</p>}
        <div className="flex justify-end gap-2"><Button type="button" onClick={() => setDialog(undefined)}>Cancel</Button>
          <Button type="submit" variant={dialog?.kind === 'delete' ? 'danger' : 'primary'} disabled={dialog?.kind !== 'delete' && !text.trim()}>{dialog?.kind === 'new' ? 'Start' : dialog?.kind === 'reply' ? 'Send' : dialog?.kind === 'rename' ? 'Rename' : 'Delete thread'}</Button></div>
      </form>
    </Modal>
    <Modal open={switcher} onOpenChange={setSwitcher} title="Recent threads">
      <div className="mt-2 flex flex-col" onKeyDown={arrows}>{live.slice(0, 6).map((thread) => <BaseButton key={thread.id} type="button" data-row="" className="row rounded-control!" onClick={() => pick(thread.id)}>
        <span className="lead"><Mark status={thread.status} /></span><span className="grow-title">{thread.title}</span><span className="meta">{thread.project}</span></BaseButton>)}</div>
    </Modal>
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);
