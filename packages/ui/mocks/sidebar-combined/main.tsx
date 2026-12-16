import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowDownIcon, ArrowUpIcon, BaseButton, BlocksIcon, Button, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon,
  CircleDashedIcon, ComposeIcon, createToaster, EllipsisSolidIcon, FileTextIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, HoverCard, HoverCardContent,
  HoverCardTrigger, EmptyState, Modal, StatusLabel, TriangleAlertIcon, CircleIcon, CircleXIcon, PencilIcon, PinIcon, PlusIcon, SearchIcon, Select, TextareaField, TextField, TrashIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, SettingsIcon,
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
  ...['Persist sidebar widths', 'Terminal tab restore', 'Usage meter colors', 'Trust folder dialog', 'Image attachments'].map((title, index) => ({ id: `x${index}`, project: 'yokai', title, age: `${index + 2}d`, agent: 'Codex', last: 'Done.' })),
  { id: 'old', project: 'yokai', title: 'Try the old icon set', age: '9d', agent: 'Codex', last: 'Compared.', archived: true },
  { id: '7', project: 'website', title: 'Pick a font pairing', age: '2d', agent: 'Ollama', last: 'Two pairings compared.' },
];
/** Shape, words and tone, as StatusLabel draws them. */
const statuses = {
  needs: { label: 'Needs you', indicator: 'attention' as const, color: 'text-caution', Shape: TriangleAlertIcon },
  failed: { label: 'Failed', indicator: 'failed' as const, color: 'text-danger', Shape: CircleXIcon },
  running: { label: 'Running', indicator: 'running' as const, color: 'text-info', Shape: CircleDashedIcon },
  unread: { label: 'Unread', indicator: 'off' as const, color: 'text-muted', Shape: CircleIcon },
};
const initialProjects = ['yokai', 'ui-sdk', 'website'];
const agents = ['Claude Code', 'Codex', 'Cursor', 'Grok Build'];
const widths = { narrow: 'w-52', regular: 'w-58', wide: 'w-72' };
type Section = 'home' | 'ext' | 'tools' | 'settings';
const pages = {
  ext: { title: 'Extensions', description: 'Add abilities to Yokai. Extensions run as trusted code.', rows: [['Hello Yokai', 'A sample command and view', 'On'], ['GitHub review', 'Review pull requests from a thread', 'Off']] },
  tools: { title: 'Tools', description: 'What your extensions register for you and your agents.', rows: [['Echo', 'Hello Yokai', ''], ['Word count', 'Hello Yokai', '']] },
};
const settingsPages = {
  General: [['Open on launch', 'Last thread'], ['Keep the Mac awake while agents work', 'On'], ['Ask before quitting', 'On']],
  Appearance: [['Theme', 'Dark'], ['Text size', 'Default'], ['Reduce motion', 'Follow system']],
  Shortcuts: [['New thread', '⌘N'], ['Search', '⌘K'], ['Toggle left sidebar', '⌘B']],
  Providers: [['Claude Code', 'Ready'], ['Codex', 'Update available'], ['Cursor', 'Ready']],
  Permissions: [['New threads may', 'Ask first'], ['Trusted folders', '3']],
};
type SettingsPage = keyof typeof settingsPages;
type Dialog = { kind: 'project' } | { kind: 'new'; project: string } | { kind: 'reply' | 'rename' | 'delete'; id: string };
const isWaiting = (thread: Thread) => thread.status === 'needs' || thread.status === 'failed';
function YokaiMark() {
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" fill="currentColor" className="shrink-0"><path fillRule="evenodd" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2ZM9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z" /></svg>;
}
const toaster = createToaster({ duration: 8000 });

const next = <Value,>(values: readonly Value[], value: Value) => values[(values.indexOf(value) + 1) % values.length]!;
/** Thread keys are held with Shift and Command; sidebar keys with Option and Command. */
const threadKeys: Record<string, string> = { Enter: 'reply', KeyR: 'rename', KeyP: 'pin', KeyU: 'unread', KeyA: 'archive' };
const optionKeys: Record<string, string> = { KeyS: 'recent', KeyP: 'peek', KeyR: 'width', KeyC: 'collapse', KeyA: 'alerts', KeyM: 'quiet' };
function Mark({ status, tint }: { status?: Status; tint?: boolean }) {
  if (!status) return null;
  const { label, indicator } = statuses[status];
  return <span className="shrink-0 text-xs"><StatusLabel tint={tint} indicator={indicator}>{label}</StatusLabel></span>;
}
function Shape({ status }: { status: Status }) {
  const { Shape: Glyph, color } = statuses[status];
  return <Glyph size={14} className={color} />;
}
function Icon({ label, shortcut, current, className = '', children, onClick }: { label: string; shortcut?: string; current?: boolean; className?: string; children: ReactNode; onClick?: () => void }) {
  return <Tooltip text={label} shortcut={shortcut} side="bottom"><BaseButton type="button" className={`icon ${className}`} aria-label={label} aria-current={current ? 'page' : undefined} onClick={onClick}>{children}</BaseButton></Tooltip>;
}
const Lights = () => <span className="lights" aria-hidden="true"><i /><i /><i /></span>;

type Trigger = 'edge' | 'button' | 'keys';

function App() {
  const [threads, setThreads] = useState(sample);
  const [projects, setProjects] = useState(initialProjects);
  const [folders, setFolders] = useState<string[]>([]);
  const [current, setCurrent] = useState('1');
  const [docked, setDocked] = useState(true);
  const [peek, setPeek] = useState<'pointer' | 'keys'>();
  const [trigger, setTrigger] = useState<Trigger>('edge');
  const [alerts, setAlerts] = useState(true);
  const [by, setBy] = useState('project');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [more, setMore] = useState<string[]>([]);
  const [closed, setClosed] = useState<string[]>([]);
  const [switcher, setSwitcher] = useState(false);
  const [section, setSection] = useState<Section>('home');
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('General');
  const [width, setWidth] = useState<keyof typeof widths>('regular');
  const [quiet, setQuiet] = useState(false);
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
  const selected = threads.find((thread) => thread.id === current);
  const change = (id: string, patch: Partial<Thread>) => setThreads((list) => list.map((item) => item.id === id ? { ...item, ...patch } : item));

  const stop = () => window.clearTimeout(timer.current);
  const close = () => { stop(); setPeek(undefined); };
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

  /** Runs the menu row a chord names, on the thread whose menu is open, else the focused row's, else the open one. */
  function menuKey(event: globalThis.KeyboardEvent) {
    const option = event.altKey && !event.shiftKey ? optionKeys[event.code] : undefined;
    const value = event.altKey ? undefined : event.shiftKey ? threadKeys[event.code]
      : event.code === 'Backspace' && !(event.target as HTMLElement).closest('input, textarea') ? 'delete' : undefined;
    const marked = document.querySelector('.item:has([data-open]) [data-id]') ?? document.activeElement?.closest('[data-id]');
    const thread = live.find((item) => item.id === (marked?.getAttribute('data-id') ?? (section === 'home' ? current : '')));
    if (!option && !(value && thread)) return false;
    event.preventDefault();
    if (document.querySelector('[role="menu"]')) document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    if (option) optionAction(option);
    else if (thread && value) {
      const busy = thread.status === 'running';
      const off = (value === 'reply' && thread.status === 'needs') || (value === 'archive' && (busy || thread.status === 'needs')) || (value === 'delete' && busy);
      if (!off) threadAction(thread, value);
    }
    return true;
  }

  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && !dialog && menuKey(event)) return;
      if (mod && event.shiftKey && key === 'n') { event.preventDefault(); openDialog({ kind: 'project' }); }
      else if (mod && key === 'b') {
        event.preventDefault();
        if (event.shiftKey && !docked) setPeek((value) => value ? undefined : 'keys');
        else { setDocked((value) => !value); close(); }
      } else if (mod && key === 'e') { event.preventDefault(); close(); setSwitcher(true); }
      else if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });

  function simulate(kind: 'needs' | 'unread') {
    const target = live.find((thread) => thread.status === 'running') ?? live.find((thread) => !thread.status);
    if (!target) return;
    const next = queued[target.id];
    change(target.id, { status: kind === 'unread' && next ? 'running' : kind, age: 'now', ...(kind === 'needs' ? { ask: 'Edit src/launch.tsx' } : next ? { last: `Following up: ${next}` } : {}) });
    if (kind === 'unread' && next) setQueued((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== target.id)));
    const message = `${target.title} ${kind === 'needs' ? 'needs you' : 'finished'}`;
    if (alerts && !quiet && !docked) toaster(message, { data: target.id });
  }

  const openDialog = (next: Dialog, value = '') => { setText(value); setFolders([]); setDialog(next); close(); };
  function submit() {
    if (!dialog) return;
    const value = text.trim();
    if (dialog.kind === 'project') {
      if (!value || !folders.length || projects.includes(value)) return;
      setProjects((list) => [...list, value]);
    } else if (dialog.kind === 'new') {
      if (!value) return;
      setThreads((list) => [{ id: `n${list.length}`, project: dialog.project, title: value.slice(0, 60), status: 'running', age: 'now', agent, last: 'Starting' }, ...list]);
      toaster(`Started in ${dialog.project}`, { data: `n${threads.length}` });
    } else if (dialog.kind === 'delete') {
      setThreads((list) => list.filter((item) => item.id !== dialog.id));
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
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
    const at = stops.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    stops[(at + (event.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length]?.focus();
  }

  function threadAction(thread: Thread, value: string) {
    if (value === 'reply') openDialog({ kind: 'reply', id: thread.id });
    if (value === 'rename') openDialog({ kind: 'rename', id: thread.id }, thread.title);
    if (value === 'delete') openDialog({ kind: 'delete', id: thread.id });
    if (value === 'pin') change(thread.id, { pinned: !thread.pinned });
    if (value === 'unread') change(thread.id, { status: 'unread' });
    if (value === 'archive') { change(thread.id, { archived: true }); toaster(`Archived ${thread.title}`, { data: `undo:${thread.id}` }); }
  }
  const threadMenu = (thread: Thread, label: string) => <ActionMenu label={label} trigger={<EllipsisSolidIcon size={15} />} onAction={(value) => threadAction(thread, value)} items={[
          { value: 'reply', label: 'Send follow-up', shortcut: '⇧⌘↵', icon: <ComposeIcon size={15} />, disabled: thread.status === 'needs', detail: thread.status === 'needs' ? 'Answer the request first' : undefined },
          { value: 'rename', label: 'Rename', shortcut: '⇧⌘R', icon: <PencilIcon size={15} /> },
          { value: 'pin', label: thread.pinned ? 'Unpin' : 'Pin', shortcut: '⇧⌘P', icon: <PinIcon size={15} /> },
          { value: 'unread', label: 'Mark unread', shortcut: '⇧⌘U', icon: <FileTextIcon size={15} /> },
          { value: 'archive', label: 'Archive', shortcut: '⇧⌘A', icon: <ArrowDownIcon size={15} />, separated: true, disabled: thread.status === 'running' || thread.status === 'needs' },
          { value: 'delete', label: 'Delete', shortcut: '⌘⌫', icon: <TrashIcon size={15} />, danger: true, disabled: thread.status === 'running' },
        ]} />;

  function row(thread: Thread, meta?: string) {
    return <div className="item" key={thread.id}>
      <HoverCard delay={450} closeDelay={160}>
        <HoverCardTrigger render={<BaseButton type="button" data-row="" data-id={thread.id} className="row" aria-current={thread.id === current && section === 'home' ? 'page' : undefined} onClick={() => pick(thread.id)}>
          <span className="lead">{thread.status ? <span role="img" aria-label={statuses[thread.status].label} className="grid place-items-center"><Shape status={thread.status} /></span>
            : thread.pinned && <span role="img" aria-label="Pinned" className="grid place-items-center text-subtle"><PinIcon size={14} /></span>}</span>
          <span className={`grow-title ${thread.status ? 'text-ink' : ''}`}>{thread.title}</span>
          {meta && <span className="meta item-end max-w-16 truncate">{meta}</span>}
        </BaseButton>} />
        <HoverCardContent>
          <div className="px-3 py-2 text-xs">
            <p className="m-0 font-semibold wrap-anywhere">{thread.title}</p>
            <p className="m-0 mt-0.5 text-subtle">{thread.agent} · {thread.project} · main</p>
            <p className="m-0 mt-2 text-muted">{thread.last}</p>
            {queued[thread.id] && <p className="rule-t m-0 mt-2 pt-1.5 text-subtle">Queued: {queued[thread.id]}</p>}
            {thread.status === 'needs' && thread.ask && <p className="m-0 mt-2 rounded-control bg-inset px-2 py-1.5 font-mono">{thread.ask}</p>}
            <Button variant="secondary" className="mt-2" onClick={() => pick(thread.id)}>{thread.status === 'needs' ? 'Review in thread' : 'Open'}</Button>
            {thread.status !== 'needs' && <Button variant="ghost" className="ms-1 mt-2" onClick={() => openDialog({ kind: 'reply', id: thread.id })}>Follow up</Button>}
          </div>
        </HoverCardContent>
      </HoverCard>
      <span className="item-action">{threadMenu(thread, `Actions for ${thread.title}`)}
      </span>
    </div>;
  }
  const group = (name: string, items: Thread[], meta: (thread: Thread) => string) => items.length === 0 ? null
    : <div className="group" key={name}><div className="label">{name}<span className="font-normal">{items.length}</span></div>{items.map((thread) => row(thread, meta(thread)))}</div>;

  const archived = threads.filter((thread) => thread.archived);
  const names = [...new Set([...projects, ...live.map((thread) => thread.project)])];
  const rest = live.filter((thread) => !isWaiting(thread) && !thread.pinned);

  function optionAction(value: string) {
    if (value === 'recent') setBy(by === 'recent' ? 'project' : 'recent');
    if (value === 'alerts') setAlerts(!alerts);
    if (value === 'quiet') setQuiet(!quiet);
    if (value === 'collapse') setClosed(closed.length ? [] : names);
    // The two settings with choices step to the next one from the keyboard.
    if (value === 'peek') setTrigger(next(['edge', 'button', 'keys'] as const, trigger));
    if (value === 'width') setWidth(next(['narrow', 'regular', 'wide'] as const, width));
  }
  const options = <ActionMenu label="Sidebar options" hint="Sidebar options" side="bottom" trigger={<SlidersIcon size={15} />} onAction={optionAction} items={[
        { value: 'recent', label: 'Sort by recent', shortcut: '⌥⌘S', checked: by === 'recent' },
        { value: 'peek', label: 'Peek', shortcut: '⌥⌘P', icon: <PanelLeftOpenIcon size={15} />, choices: { value: trigger, onChoose: (value) => setTrigger(value as Trigger), options: [
          { value: 'edge', label: 'Edge and button', icon: <PanelLeftOpenIcon size={15} />, tone: 'neutral' },
          { value: 'button', label: 'Button only', icon: <PanelLeftOpenIcon size={15} />, tone: 'neutral' },
          { value: 'keys', label: 'Keyboard only', icon: <PanelLeftOpenIcon size={15} />, tone: 'neutral' },
        ] } },
        { value: 'width', label: 'Width', shortcut: '⌥⌘R', icon: <SlidersIcon size={15} />, choices: { value: width, onChoose: (value) => setWidth(value as keyof typeof widths), options: (['narrow', 'regular', 'wide'] as const).map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1), icon: <SlidersIcon size={15} />, tone: 'neutral' as const })) } },
        { value: 'collapse', label: closed.length ? 'Expand all projects' : 'Collapse all projects', shortcut: '⌥⌘C', icon: <FolderIcon size={15} /> },
        { value: 'alerts', label: 'Alerts while hidden', shortcut: '⌥⌘A', checked: alerts, separated: true },
        { value: 'quiet', label: 'Do not disturb', shortcut: '⌥⌘M', checked: quiet },
      ]} />;

  const sectionButton = (id: Section, name: string, Glyph: typeof BlocksIcon) => {
    const label = id === 'settings' ? `${name}, 1 provider update` : name;
    return <Tooltip text={label} side="top"><BaseButton type="button" className="icon nav-button relative" aria-label={label} aria-current={section === id ? 'page' : undefined} onClick={() => { setSection(id); close(); }}>
      <Glyph size={16} />{id === 'settings' && <span aria-hidden="true" className="rail-dot" />}
    </BaseButton></Tooltip>;
  };

  const sectionRow = (id: Section, name: string, Glyph: typeof BlocksIcon) => <BaseButton type="button" data-row="" className="row" aria-current={section === id ? 'page' : undefined} onClick={() => { setSection(id); close(); }}>
    <span className="lead"><Glyph size={16} /></span><span className="grow-title text-ink">{name}</span>
  </BaseButton>;

  const column = <div className={`side ${widths[width]}`} onKeyDown={arrows}>
    {docked && !narrow && <div className="bar"><Lights /><Icon label="Hide sidebar" shortcut="⌘B" onClick={() => setDocked(false)}><PanelLeftCloseIcon size={16} /></Icon>
      <span className="flex-1" />
      <Icon label="Back" shortcut="⌘["><ChevronLeftIcon size={16} /></Icon><Icon label="Forward" shortcut="⌘]"><ChevronRightIcon size={16} /></Icon></div>}
    <div className="group inset shrink-0 pt-3">
      <BaseButton type="button" data-row="" autoFocus={peek === 'keys'} className="row" onClick={() => openDialog({ kind: 'new', project: selected?.project ?? projects[0]! })}><span className="lead"><ComposeIcon size={16} /></span><span className="grow-title text-ink">New thread</span><span className="meta">⌘N</span></BaseButton>
      <BaseButton type="button" data-row="" className="row" onClick={() => { close(); setSwitcher(true); }}><span className="lead"><SearchIcon size={16} /></span><span className="grow-title text-ink">Search</span><span className="meta">⌘K</span></BaseButton>
    </div>
    <div className="scroll">
      <nav aria-label="App sections" className="group pt-0.5">{sectionRow('ext', 'Extensions', BlocksIcon)}{sectionRow('tools', 'Tools', WrenchIcon)}</nav>
      {live.length === 0 ? <div className="px-2 py-3 text-xs text-subtle"><p className="m-0 mb-2">No threads yet.</p><Button onClick={() => openDialog({ kind: 'new', project: projects[0]! })}><PlusIcon size={14} />Start a thread</Button><Button className="ms-1" onClick={() => openDialog({ kind: 'project' })}><FolderAddIcon size={15} />New project</Button></div>
        : by === 'recent' ? <div className="group"><div className="label">Recent{options}</div>{live.map((thread) => row(thread, thread.age))}</div>
          : <>
            {group('Needs you', waiting, (thread) => thread.project)}
            {group('Pinned', live.filter((thread) => thread.pinned && !isWaiting(thread)), (thread) => thread.project)}
            <div className="group"><div className="label">Projects<span className="flex">{options}<Icon label="New project" shortcut="⌘⇧N" onClick={() => openDialog({ kind: 'project' })}><FolderAddIcon size={15} /></Icon></span></div>
            {names.map((name) => {
              const all = live.filter((thread) => thread.project === name);
              const items = rest.filter((thread) => thread.project === name);
              const shut = closed.includes(name);
              const top = (['needs', 'failed', 'running', 'unread'] as const).find((status) => all.some((thread) => thread.status === status));
              return <div key={name}>
                <div className="item"><BaseButton type="button" data-row="" className="row" aria-expanded={!shut} onClick={() => setClosed(shut ? closed.filter((item) => item !== name) : [...closed, name])}>
                  <span className="lead">{shut ? <FolderIcon size={16} /> : <FolderOpenIcon size={16} />}</span><span className={`grow-title text-ink ${selected?.project === name ? 'font-semibold' : ''}`}>{name}</span>{shut && top && <span role="img" aria-label={statuses[top].label} className="grid shrink-0 place-items-center"><Shape status={top} /></span>}
                </BaseButton><span className="item-action"><Icon label={`New thread in ${name}`} onClick={() => openDialog({ kind: 'new', project: name })}><PlusIcon size={14} /></Icon></span></div>
                {!shut && all.length === 0 && <p className="m-0 py-1 ps-8.5 text-xs text-subtle">No threads yet.</p>}
                {!shut && (more.includes(name) ? items : items.slice(0, 5)).map((thread) => row(thread, thread.age))}
                {!shut && items.length > 5 && <BaseButton type="button" data-row="" className="row" onClick={() => setMore(more.includes(name) ? more.filter((item) => item !== name) : [...more, name])}><span className="lead" /><span className="grow-title text-xs text-subtle">{more.includes(name) ? 'Show less' : `Show ${items.length - 5} more`}</span></BaseButton>}
              </div>;
            })}
            </div>
          </>}
      {archived.length > 0 && <div className="group">
        <BaseButton type="button" data-row="" className="row" aria-expanded={archiveOpen} onClick={() => setArchiveOpen(!archiveOpen)}><span className="lead">{archiveOpen ? <ChevronDownIcon size={13} /> : <ChevronRightIcon size={13} />}</span><span className="grow-title">Archived</span><span className="meta">{archived.length}</span></BaseButton>
        {archiveOpen && archived.map((thread) => <div className="item" key={thread.id}><BaseButton type="button" data-row="" className="row"><span className="lead" /><span className="grow-title text-subtle">{thread.title}</span></BaseButton>
          <span className="item-action"><Button className="h-control! px-2! text-caption!" onClick={() => change(thread.id, { archived: false })}>Restore</Button></span></div>)}
      </div>}
    </div>
    <div className="rail">
      <BaseButton type="button" className="brand home" aria-label="Home" onClick={() => setSection('home')}><YokaiMark />yokai</BaseButton><span className="flex-1" />
      {sectionButton('settings', 'Settings', SettingsIcon)}
    </div>
  </div>;


  return <div className="flex h-dvh flex-col">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-2 bg-inset px-3 py-2"><strong className="me-2">One column + peek</strong>
      <span className="text-xs text-muted">Try:</span>
      <Button onClick={() => simulate('needs')}>An agent needs you</Button><Button onClick={() => simulate('unread')}>A turn finishes</Button>
      <Button onClick={() => setDocked(!docked)}>{docked ? 'Hide sidebar' : 'Keep sidebar open'}</Button>
      <Button onClick={() => { setDocked(false); setPeek('keys'); }}>Peek by keyboard</Button><Button onClick={() => setSwitcher(true)}>Recent switcher</Button>
      <Button onClick={() => { setThreads([]); setCurrent(''); }}>Empty</Button>
      <Button onClick={() => setNarrow(!narrow)}>{narrow ? 'Wide window' : 'Narrow window'}</Button><Button onClick={() => setLight(!light)}>{light ? 'Dark' : 'Light'}</Button>
      <Button onClick={() => location.reload()}>Reset</Button>
    </header>
    <div className={`relative flex min-h-0 flex-1 bg-canvas ${narrow ? 'mx-auto w-[38rem] max-w-full' : ''}`}>
      {section === 'settings' ? <>
      <div className={`side ${widths[width]}`} style={{ borderInlineEnd: '1px solid var(--color-line)' }} onKeyDown={arrows}>
        <div className="bar"><Lights /></div>
        <div className="group inset shrink-0 pt-3">
          <BaseButton type="button" data-row="" autoFocus className="row" onClick={() => setSection('home')}><span className="lead"><ChevronLeftIcon size={16} /></span><span className="grow-title text-ink">Back to app</span></BaseButton>
        </div>
        <nav aria-label="Settings" className="scroll"><div className="group"><div className="label">Settings</div>
          {(Object.keys(settingsPages) as SettingsPage[]).map((name) => <BaseButton key={name} type="button" data-row="" className="row" aria-current={settingsPage === name ? 'page' : undefined} onClick={() => setSettingsPage(name)}>
            <span className="grow-title text-ink">{name}</span>{name === 'Providers' && <span className="update"><ArrowUpIcon size={12} />1</span>}
          </BaseButton>)}
        </div></nav>
      </div>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="bar px-4!"><h1 className="m-0 text-ui font-semibold">{settingsPage}</h1></div>
        <div className="page">
          {settingsPages[settingsPage].map(([name, value]) => <div key={name} className="page-row"><span className="min-w-0 flex-1">{name}</span><span className="text-xs text-muted">{value}</span></div>)}
        </div>
      </main>
      </> : <>
      {docked && !narrow && <div className="flex min-h-0" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>{column}</div>}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="bar px-4!">
          {(!docked || narrow) && <><Lights /><span className="relative" onPointerEnter={() => enter('button')} onPointerLeave={leave}>
            <Icon label="Keep sidebar open" shortcut="⌘B" onClick={() => { setDocked(true); close(); }}><PanelLeftOpenIcon size={16} /></Icon>
  </span>
            <Icon label="New thread" shortcut="⌘N" onClick={() => openDialog({ kind: 'new', project: selected?.project ?? projects[0]! })}><ComposeIcon size={16} /></Icon></>}
          {section === 'home' && selected && <><span className="ms-2 flex min-w-0 items-center gap-1.5 text-ui"><span className="shrink-0 text-subtle">{selected.project}</span><ChevronRightIcon size={13} className="shrink-0 text-subtle" /><span className="truncate font-semibold">{selected.title}</span></span>
            <span className="flex-1" />
            {threadMenu(selected, 'Thread actions')}</>}
          {section !== 'home' && <span className="ms-2 text-ui font-semibold">{pages[section].title}</span>}
        </div>
        {section !== 'home' ? <div className="page">
          <p className="m-0 mb-3 text-xs text-muted">{pages[section].description}</p>
          {pages[section].rows.map(([name, detail, state]) => <div key={name} className="page-row">
            <span className="flex min-w-0 flex-1 flex-col"><span>{name}</span><span className="text-xs text-subtle">{detail}</span></span>
            {state ? <span className="text-xs text-muted">{state}</span> : <Button variant="secondary">Run</Button>}
          </div>)}
        </div> : <div className="grid flex-1 place-content-center p-8">
          {live.length === 0 ? <EmptyState icon={<ComposeIcon size={16} />} title="No threads yet" description="Start one in a project, or without one."
            action={<Button variant="primary" onClick={() => openDialog({ kind: 'new', project: projects[0]! })}>New thread</Button>} />
            : <ul className="m-0 grid max-w-md gap-1.5 ps-4 text-xs text-subtle">
              <li>⌘B hides the column; point at the left edge to bring it back.</li><li>⌘⇧B peeks from the keyboard; Up and Down move between rows.</li>
              <li>The open column and the peek are the same. Escape shuts a peek.</li><li>⌘E switches between recent threads.</li><li>Hover a row to read the last reply without opening it.</li>
            </ul>}
        </div>}
      </main>
      {(!docked || narrow) && <div aria-hidden="true" className="absolute bottom-0 start-0 top-11 w-2" onPointerEnter={() => enter('edge')} onPointerLeave={leave} />}
      {(!docked || narrow) && peek && <div ref={panel} className="peek ui-overlay-surface ui-edge" role="region" aria-label="Sidebar peek" onPointerEnter={stop} onPointerLeave={leave}>{column}</div>}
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
      </>}
    </div>
    <Modal open={Boolean(dialog)} onOpenChange={() => setDialog(undefined)} title={dialog?.kind === 'project' ? 'New project' : dialog?.kind === 'new' ? 'New thread' : dialog?.kind === 'reply' ? 'Send follow-up' : dialog?.kind === 'rename' ? 'Rename thread' : 'Delete thread?'}>
      <form className="mt-3 grid gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        {dialog?.kind === 'project' && <><TextField autoFocus label="Name" value={text} onChange={(event) => setText(event.currentTarget.value)} error={projects.includes(text.trim()) ? 'A project with this name already exists.' : undefined} />
          <div className="grid justify-items-start gap-1.5">{folders.map((folder) => <p key={folder} className="m-0 flex items-center gap-1.5 text-xs text-muted"><FolderIcon size={13} />{folder}</p>)}
            <Button type="button" onClick={() => setFolders((list) => [...list, `~/Repositories/${text.trim() || 'folder'}${list.length ? `-${list.length + 1}` : ''}`])}><FolderAddIcon size={15} />Add folders</Button></div></>}
        {dialog?.kind === 'new' && <><div className="flex gap-2"><Select label="Project" variant="filled" value={dialog.project} items={projects.map((value) => ({ value, label: value }))} onValueChange={(project) => setDialog({ kind: 'new', project })} />
          <Select label="Agent" variant="filled" value={agent} items={agents.map((value) => ({ value, label: value }))} onValueChange={setAgent} /></div>
          <TextareaField autoFocus label="What should it do?" rows={3} value={text} onChange={(event) => setText(event.currentTarget.value)} /></>}
        {dialog?.kind === 'reply' && <TextareaField autoFocus label="Message" rows={3} value={text} onChange={(event) => setText(event.currentTarget.value)} />}
        {dialog?.kind === 'rename' && <TextField autoFocus label="Title" value={text} onChange={(event) => setText(event.currentTarget.value)} />}
        {dialog?.kind === 'delete' && <p className="m-0 text-ui text-muted">The thread and its transcript are removed. This cannot be undone.</p>}
        <div className="flex justify-end gap-2"><Button type="button" onClick={() => setDialog(undefined)}>Cancel</Button>
          <Button type="submit" variant={dialog?.kind === 'delete' ? 'danger' : 'primary'} disabled={dialog?.kind !== 'delete' && (!text.trim() || (dialog?.kind === 'project' && (!folders.length || projects.includes(text.trim()))))}>{dialog?.kind === 'project' ? 'Create project' : dialog?.kind === 'new' ? 'Start' : dialog?.kind === 'reply' ? 'Send' : dialog?.kind === 'rename' ? 'Rename' : 'Delete thread'}</Button></div>
      </form>
    </Modal>
    <Modal open={switcher} onOpenChange={setSwitcher} title="Recent threads">
      <div className="mt-2 flex flex-col" onKeyDown={arrows}>{live.slice(0, 6).map((thread) => <BaseButton key={thread.id} type="button" data-row="" className="row" onClick={() => pick(thread.id)}>
        <span className="grow-title">{thread.title}</span><span className="meta">{thread.project}</span><Mark status={thread.status} /></BaseButton>)}</div>
    </Modal>
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);
