// The left sidebar by project: one line a thread, with a single status indicator before its name.
import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArchiveIcon, BaseButton, BlocksIcon, BranchIcon, Button, ChevronLeftIcon, ChevronRightIcon, CircleXIcon, ComposeIcon, EllipsisIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, HoverCard,
  HoverCardContent, HoverCardTrigger, IconButton, Keycaps, MessageIcon, PanelLeftCloseIcon, PencilIcon, PinIcon, PlusIcon, QuestionIcon, SearchField, SettingsIcon, SlidersIcon, Spinner, TrashIcon,
} from '../../src';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import './style.css';

type State = 'needs' | 'failed' | 'unread' | 'running' | 'read';
interface Thread {
  id: string; title: string; project: string; state: State; age: string; agent: 'claude' | 'codex' | 'cursor'; line: string;
  branch?: string; added?: number; removed?: number; step?: string; pinned?: boolean; archived?: boolean;
}

const logos = { claude, codex, cursor };
const agents = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor' };
const words: Record<State, string> = { needs: 'Needs you', failed: 'Failed', unread: 'New reply', running: 'Working', read: 'Finished' };
const tones: Record<State, string> = { needs: 'text-caution', failed: 'text-danger', unread: 'text-positive', running: 'text-info', read: 'text-subtle' };
/** The order in a project, and which status a closed project shows. */
const urgency: State[] = ['needs', 'failed', 'unread', 'running', 'read'];
const projects = ['yokai', 'ui-sdk', 'website', 'No project'];

const start: Thread[] = [
  { id: 'approve', title: 'Show approvals as readable requests', project: 'yokai', state: 'needs', age: '4m', agent: 'codex', line: 'Wants to run pnpm test:desktop', branch: 'approvals', added: 84, removed: 12, step: 'Step 3 of 4' },
  { id: 'question', title: 'Draft the launch page', project: 'website', state: 'needs', age: '9m', agent: 'claude', line: 'Which headline should lead?' },
  { id: 'risky', title: 'Clean up old build output', project: 'ui-sdk', state: 'needs', age: '12m', agent: 'cursor', line: 'Wants to run rm -rf ../shared/dist' },
  { id: 'failed', title: 'Fix resizable handle focus ring', project: 'ui-sdk', state: 'failed', age: '35m', agent: 'cursor', line: 'Usage limit reached' },
  { id: 'reply', title: 'Add Cursor over ACP', project: 'yokai', state: 'unread', age: '18m', agent: 'cursor', line: 'The adapter is in and tests pass', branch: 'acp-cursor', added: 412, removed: 9 },
  { id: 'open', title: 'Redesign the left sidebar', project: 'yokai', state: 'running', age: '2m', agent: 'claude', line: 'Editing style.css', added: 126, removed: 31, step: 'Step 2 of 4' },
  { id: 'pin', title: 'Release checklist', project: 'yokai', state: 'read', age: '2d', agent: 'claude', line: 'Ready for the next version', pinned: true },
  { id: 'r1', title: 'Activity labels with grouped summaries', project: 'yokai', state: 'read', age: '1d', agent: 'claude', line: '' },
  { id: 'r2', title: 'Move threads between Macs', project: 'yokai', state: 'read', age: '3d', agent: 'codex', line: '' },
  { id: 'r3', title: 'Color themes from three values', project: 'yokai', state: 'read', age: '4d', agent: 'claude', line: '' },
  { id: 'r4', title: 'Terminal font fallback', project: 'yokai', state: 'read', age: '5d', agent: 'codex', line: '' },
  { id: 'r5', title: 'Tree keyboard navigation', project: 'ui-sdk', state: 'read', age: '3d', agent: 'codex', line: '' },
  { id: 'r6', title: 'Pricing copy', project: 'website', state: 'read', age: '6d', agent: 'claude', line: '' },
  { id: 'r7', title: 'Compare local models for titles', project: 'No project', state: 'read', age: '5h', agent: 'codex', line: '' },
];

function Face() {
  const mask = useId();
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" className="shrink-0 text-ink">
    <mask id={mask}><rect width="24" height="24" fill="white" /><ellipse cx="9" cy="11.5" rx="1.6" ry="3" fill="black" /><ellipse cx="15" cy="11.5" rx="1.6" ry="3" fill="black" /></mask>
    <path mask={`url(#${mask})`} fill="currentColor" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z" />
  </svg>;
}
/** The one mark a thread has. Each status has its own shape, so color is never the only sign; a finished thread has none. */
function Status({ state }: { state: State }) {
  return <span className={`grid size-4 shrink-0 place-items-center ${tones[state]}`}>
    {state === 'running' ? <Spinner /> : state === 'needs' ? <QuestionIcon size={16} /> : state === 'failed' ? <CircleXIcon size={16} /> : state === 'unread' && <MessageIcon size={16} />}
  </span>;
}

function App() {
  const [threads, setThreads] = useState(start);
  const [current, setCurrent] = useState('open');
  const [shut, setShut] = useState<string[]>([]);
  const [more, setMore] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [numbers, setNumbers] = useState(false);
  const [undo, setUndo] = useState<Thread>();

  const patch = (id: string, change: Partial<Thread>) => setThreads((old) => old.map((item) => item.id === id ? { ...item, ...change } : item));
  const flip = (list: string[], name: string) => list.includes(name) ? list.filter((item) => item !== name) : [...list, name];
  const focusRow = (id?: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-id="${id}"] > .open`)?.focus());
  const focusFind = () => document.getElementById('find')?.focus();

  const text = query.trim().toLowerCase();
  const live = threads.filter((item) => !item.archived && `${item.title} ${item.project}`.toLowerCase().includes(text));
  const pinned = live.filter((item) => item.pinned);
  const inProject = (name: string) => urgency.flatMap((state) => live.filter((item) => item.project === name && !item.pinned && item.state === state));
  const isShut = (name: string) => !text && shut.includes(name);
  // Three finished threads show at rest; one with a status always does.
  const listed = (name: string) => {
    const all = inProject(name);
    return isShut(name) ? [] : text || more.includes(name) ? all : [...all.filter(({ state }) => state !== 'read'), ...all.filter(({ state }) => state === 'read').slice(0, 3)];
  };
  const order = [...pinned, ...projects.flatMap(listed)].map(({ id }) => id);
  const selected = threads.find(({ id }) => id === current)!;

  function open(id: string) {
    setCurrent(id);
    if (threads.find((item) => item.id === id)?.state === 'unread') patch(id, { state: 'read' });
  }
  function archive(thread: Thread) {
    if (thread.state === 'needs' || thread.state === 'running') return;
    const at = order.indexOf(thread.id);
    patch(thread.id, { archived: true });
    setUndo(thread);
    focusRow(order[at + 1] ?? order[at - 1]);
  }

  useEffect(() => {
    const down = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Control' || event.key === 'Meta') setNumbers(true);
      const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
      if (digit && (event.ctrlKey || event.metaKey)) { event.preventDefault(); const id = order[Number(digit) - 1]; if (id) open(id); }
      else if (event.key === '/' && !(event.target as Element).matches?.('input')) { event.preventDefault(); focusFind(); }
    };
    const up = (event: globalThis.KeyboardEvent) => { if (event.key === 'Control' || event.key === 'Meta') setNumbers(false); };
    const blur = () => setNumbers(false);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  });

  function rowKeys(event: KeyboardEvent, thread: Thread) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const at = order.indexOf(thread.id);
    const act = { ArrowDown: () => focusRow(order[at + 1]), ArrowUp: () => focusRow(order[at - 1]), e: () => archive(thread), p: () => patch(thread.id, { pinned: !thread.pinned }) }[event.key];
    if (act) { event.preventDefault(); act(); }
  }

  function row(thread: Thread) {
    const { state } = thread;
    const number = order.indexOf(thread.id) + 1;
    const numbered = numbers && number <= 9;
    const here = current === thread.id;
    const busy = state === 'needs' || state === 'running';
    return <li key={thread.id} data-id={thread.id} data-current={here || undefined} data-numbered={numbered || undefined} className="thread">
      <HoverCard>
        <HoverCardTrigger render={<BaseButton type="button" className="open" aria-current={here ? 'page' : undefined} aria-description={state === 'read' ? undefined : words[state]}
          onClick={() => open(thread.id)} onKeyDown={(event) => rowKeys(event, thread)}>
          <Status state={state} />
          <span className={`min-w-0 flex-1 truncate${state === 'read' ? '' : ' text-ink'}`}>{thread.title}</span>
          <span className="end">{numbered ? <Keycaps keys={`⌘ ${number}`} /> : thread.age}</span>
        </BaseButton>} />
        <HoverCardContent>
          <div className="grid gap-2 p-3 text-xs">
            <p className="m-0 text-ui font-medium wrap-anywhere">{thread.title}</p>
            <p className="m-0 text-muted wrap-anywhere"><span className={tones[state]}>{words[state]}</span>{thread.line && ` · ${thread.line}`}</p>
            <div className="grid gap-1">
              <span className="line"><img src={logos[thread.agent]} alt="" width={12} height={12} className={thread.agent === 'codex' ? 'logo-dark shrink-0' : 'shrink-0'} />{agents[thread.agent]}{thread.step && ` · ${thread.step}`}</span>
              {thread.added !== undefined && <span className="line">{thread.branch && <><BranchIcon size={12} className="shrink-0" /><span className="min-w-0 truncate">{thread.branch}</span></>}
                <span className="shrink-0 tabular-nums"><span className="text-positive">+{thread.added}</span> <span className="text-danger">−{thread.removed}</span></span></span>}
            </div>
          </div>
        </HoverCardContent>
      </HoverCard>
      <span className="quick"><ActionMenu label={`Actions for ${thread.title}`} hint="Thread actions" trigger={<EllipsisIcon size={16} />} items={[
        { value: 'pin', label: thread.pinned ? 'Unpin' : 'Pin', shortcut: 'P', icon: <PinIcon size={16} /> },
        { value: 'rename', label: 'Rename', icon: <PencilIcon size={16} /> },
        { value: 'archive', label: 'Archive', shortcut: 'E', icon: <ArchiveIcon size={16} />, separated: true, disabled: busy },
        { value: 'delete', label: 'Delete', icon: <TrashIcon size={16} />, danger: true, disabled: state === 'running' },
      ]} onAction={(value) => { if (value === 'archive') archive(thread); if (value === 'pin') patch(thread.id, { pinned: !thread.pinned }); }} /></span>
    </li>;
  }
  const rows = (items: Thread[]) => <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] p-0">{items.map(row)}</ul>;

  return <div className="shell">
    <aside className="side" aria-label="Threads">
      <header className="flex h-toolbar shrink-0 items-center justify-between px-2">
        <IconButton label="Collapse left sidebar" shortcut="⌘ B" side="bottom"><PanelLeftCloseIcon size={16} /></IconButton>
        <span className="flex"><IconButton label="Back" side="bottom"><ChevronLeftIcon size={16} /></IconButton><IconButton label="Forward" side="bottom"><ChevronRightIcon size={16} /></IconButton></span>
      </header>
      <div className="flex shrink-0 items-center gap-1 px-2 pb-1">
        <SearchField id="find" label="Find a thread" shortcut="/" className="flex-1" value={query} autoComplete="off" onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { setQuery(''); event.currentTarget.blur(); }
            if (event.key === 'ArrowDown') { event.preventDefault(); focusRow(order[0]); }
            if (event.key === 'Enter' && text && order[0]) { open(order[0]); setQuery(''); }
          }} />
        <IconButton label={`New thread in ${selected.project}`} shortcut="⌘ N"><ComposeIcon size={16} /></IconButton>
      </div>
      <div className="scroll">
        {text && !live.length && <p className="m-0 px-2 py-1 text-xs text-muted">No threads match</p>}
        {pinned.length > 0 && <section aria-label="Pinned"><div className="heading"><h2 className="ui-group-label m-0">Pinned</h2></div>{rows(pinned)}</section>}
        <section aria-label="Projects">
          {!text && <div className="heading"><h2 className="ui-group-label m-0">Projects</h2><IconButton label="New project" shortcut="⇧ ⌘ N"><FolderAddIcon size={16} /></IconButton></div>}
          {projects.map((name) => {
            const all = inProject(name);
            const closed = isShut(name);
            const finished = all.filter(({ state }) => state === 'read').length;
            return (!text || all.length > 0) && <div key={name} className="pb-2">
              <div className="thread">
                <BaseButton type="button" aria-expanded={!closed} aria-description={closed && all[0] && all[0].state !== 'read' ? words[all[0].state] : undefined} className="project" onClick={() => setShut(flip(shut, name))}>
                  {/* Closed, a project carries the most urgent status inside it. */}
                  {closed ? all[0] && all[0].state !== 'read' ? <Status state={all[0].state} /> : <FolderIcon size={16} /> : <FolderOpenIcon size={16} />}
                  <span className="min-w-0 flex-1 truncate">{name}</span>{closed && <span className="end">{all.length}</span>}
                </BaseButton>
                <span className="quick"><IconButton label={`New thread in ${name}`}><PlusIcon size={16} /></IconButton></span>
              </div>
              {rows(listed(name))}
              {!closed && !text && finished > 3 && <BaseButton type="button" className="project text-xs! text-subtle! ps-8!" onClick={() => setMore(flip(more, name))}>{more.includes(name) ? 'Show less' : `Show ${finished - 3} more`}</BaseButton>}
            </div>;
          })}
        </section>
      </div>
      <footer className="rule-t flex h-toolbar shrink-0 items-center px-2">
        <BaseButton type="button" className="flex items-center gap-2 border-0 bg-transparent px-1 font-bold text-ink"><Face />yokai</BaseButton>
        <span className="ms-auto flex"><IconButton label="Sidebar options"><SlidersIcon size={16} /></IconButton><IconButton label="Extensions"><BlocksIcon size={16} /></IconButton><IconButton label="Settings" shortcut="⌘ ,"><SettingsIcon size={16} /></IconButton></span>
      </footer>
    </aside>
    <main className="flex min-h-0 min-w-0 flex-col">
      <header className="rule-b flex h-toolbar shrink-0 items-center gap-2 px-3">
        <span className="shrink-0 text-subtle">{selected.project}</span><ChevronRightIcon size={12} className="shrink-0 text-subtle" /><h1 className="m-0 truncate text-ui font-semibold">{selected.title}</h1>
      </header>
      <div className="mx-auto grid w-full max-w-[28rem] min-h-0 flex-1 content-start gap-3 overflow-auto p-6">
        <h2 className="m-0 text-heading font-semibold">Status indicators</h2>
        <p className="m-0 text-xs text-muted">Pick one to set it on the open thread.</p>
        <ul className="ui-list m-0 list-none p-0">{urgency.map((state) => <li key={state} className="ui-row">
          <BaseButton type="button" aria-pressed={selected.state === state} className="version" onClick={() => patch(current, { state })}><Status state={state} />
            <span className="flex-1 text-ink">{words[state]}</span>{state === 'read' && <span className="text-caption text-subtle">No indicator</span>}</BaseButton>
        </li>)}</ul>
      </div>
    </main>
    {undo && <div role="status" className="toast ui-overlay-surface"><span className="max-w-72 truncate">Archived {undo.title}</span>
      <Button onClick={() => { patch(undo.id, { archived: false }); focusRow(undo.id); setUndo(undefined); }}>Undo</Button><Button onClick={() => setUndo(undefined)}>Close</Button></div>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);
