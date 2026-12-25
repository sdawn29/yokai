// Thread rows in the left sidebar: today beside two roomier ones, with the Yokai face as the status.
import { useId, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BaseButton, BranchIcon, CircleDashedIcon, CircleIcon, CircleXIcon, FolderIcon, FolderOpenIcon, LaptopIcon, PinIcon, Segments, TriangleAlertIcon,
} from '../../src';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import './style.css';

type State = 'needs' | 'failed' | 'running' | 'unread' | 'idle';
interface Thread {
  id: string; title: string; state: State; age: string; agent: 'claude' | 'codex' | 'cursor';
  /** What is happening, or the newest message. */ line: string;
  project?: string; branch?: string; added?: number; removed?: number; detail?: string; pinned?: boolean; machine?: string;
}

const logos = { claude, codex, cursor };
const agents = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor' };
const words: Record<State, string> = { needs: 'Needs you', failed: 'Failed', running: 'Working', unread: 'New reply', idle: '' };
const tones: Record<State, string> = { needs: 'text-caution', failed: 'text-danger', running: 'text-info', unread: 'text-positive', idle: 'text-subtle' };

const needs: Thread[] = [
  { id: 'a', title: 'Show approvals as readable requests', state: 'needs', age: '4m', agent: 'codex', line: 'Run pnpm test:desktop', project: 'yokai', branch: 'approvals', added: 84, removed: 12, detail: 'Step 3 of 4' },
  { id: 'b', title: 'Fix resizable handle focus ring', state: 'failed', age: '35m', agent: 'cursor', line: 'Usage limit reached', project: 'ui-sdk' },
];
const project: Thread[] = [
  { id: 'c', title: 'Redesign the left sidebar', state: 'running', age: '2m', agent: 'claude', line: 'Editing style.css', branch: 'main', added: 126, removed: 31, detail: 'Step 2 of 4' },
  { id: 'd', title: 'Add Cursor over ACP', state: 'unread', age: '18m', agent: 'cursor', line: 'The adapter is in and tests pass', branch: 'acp-cursor', added: 412, removed: 9 },
  { id: 'e', title: 'Activity labels with grouped summaries', state: 'idle', age: '1d', agent: 'claude', line: 'Grouped three or more calls into one row', pinned: true },
  { id: 'f', title: 'Move threads between Macs', state: 'idle', age: '3d', agent: 'codex', line: 'The original is read-only now', machine: 'mac-mini' },
];

const moods: Record<State, string | undefined> = { unread: 'M7 12Q9 8 11 12M13 12Q15 8 17 12', failed: 'M7 12L10 10M14 10L17 12', needs: undefined, running: undefined, idle: undefined };
function Face({ state, size = 20 }: { state: State; size?: number }) {
  const mask = useId();
  const [rx, ry, left] = state === 'needs' ? [2.1, 3.6, 8.6] : [1.6, 3, 9];
  return <svg role={words[state] ? 'img' : undefined} aria-label={words[state] || undefined} aria-hidden={!words[state]} width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${tones[state]}`}>
    <mask id={mask}><rect width="24" height="24" fill="white" />
      <g className={state === 'running' ? 'scan' : undefined} fill="black">
        {moods[state] ? <path d={moods[state]} stroke="black" strokeWidth="2" strokeLinecap="round" fill="none" />
          : <><ellipse cx={left} cy="11.5" rx={rx} ry={ry} /><ellipse cx={24 - left} cy="11.5" rx={rx} ry={ry} /></>}
      </g>
    </mask>
    <path mask={`url(#${mask})`} fill="currentColor" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z" />
  </svg>;
}

type Variant = 'today' | 'two' | 'three';
const Logo = ({ agent }: { agent: Thread['agent'] }) => <img src={logos[agent]} alt={agents[agent]} title={agents[agent]} width={12} height={12} className={agent === 'codex' ? 'logo-dark shrink-0' : agent === 'cursor' ? 'shrink-0' : 'shrink-0'} />;
const Counts = ({ thread }: { thread: Thread }) => thread.added === undefined ? null
  : <span className="ms-auto shrink-0 tabular-nums"><span className="text-positive">+{thread.added}</span> <span className="text-danger">−{thread.removed}</span></span>;

function Row({ thread, variant, grouped, current, onClick }: { thread: Thread; variant: Variant; grouped?: boolean; current: boolean; onClick(): void }) {
  const Old = { needs: TriangleAlertIcon, failed: CircleXIcon, running: CircleDashedIcon, unread: CircleIcon, idle: undefined }[thread.state];
  const title = <span className={`min-w-0 flex-1 truncate ${thread.state === 'idle' ? '' : 'text-ink'}`}>{thread.title}</span>;
  const age = <span className="shrink-0 text-caption text-subtle tabular-nums">{thread.age}</span>;
  return <BaseButton type="button" className="row" aria-current={current ? 'page' : undefined} onClick={onClick}>
    {variant === 'today' ? <>
      <span className="grid h-5 w-4 shrink-0 place-items-center">{Old ? <Old size={16} className={tones[thread.state]} /> : thread.pinned && <PinIcon size={16} className="text-subtle" />}</span>
      {title}<span className="shrink-0 text-caption text-subtle">{grouped ? thread.project : thread.age}</span>
    </> : <>
      <span className="grid h-5 w-5 shrink-0 place-items-center">{thread.state !== 'idle' && <Face state={thread.state} />}</span>
      <span className="grid min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1 leading-5">{title}{thread.pinned && <PinIcon size={12} className="shrink-0 text-subtle" />}{age}</span>
        {thread.state !== 'idle' && <span className="line2">
          <Logo agent={thread.agent} />
          {thread.machine && <LaptopIcon size={12} className="shrink-0" />}
          <span className="min-w-0 truncate">
            {words[thread.state] && <span className={tones[thread.state]}>{words[thread.state]} · </span>}
            {grouped && variant === 'two' ? `${thread.project} · ` : ''}{thread.line}
          </span>
        </span>}
        {thread.state !== 'idle' && variant === 'three' && (thread.branch || thread.detail || grouped) && <span className="line2">
          {thread.branch ? <BranchIcon size={12} className="shrink-0" /> : <FolderIcon size={12} className="shrink-0" />}
          <span className="min-w-0 truncate">{[grouped && thread.project, thread.branch, thread.detail].filter(Boolean).join(' · ')}</span>
          <Counts thread={thread} />
        </span>}
      </span>
    </>}
  </BaseButton>;
}

function Sidebar({ variant }: { variant: Variant }) {
  const [current, setCurrent] = useState('c');
  const row = (grouped?: boolean) => (thread: Thread) => <Row key={thread.id} thread={thread} variant={variant} grouped={grouped} current={current === thread.id} onClick={() => setCurrent(thread.id)} />;
  return <nav className="side" aria-label={variant}>
    <p className="label m-0">Needs you<span>2</span></p>{needs.map(row(true))}
    <p className="label m-0">Projects</p>
    <div className="flex h-[30px] items-center gap-2 px-2"><FolderOpenIcon size={16} />yokai</div>{project.map(row())}
    <div className="flex h-[30px] items-center gap-2 px-2"><FolderIcon size={16} /><span className="flex-1">ui-sdk</span>
      {variant === 'today' ? <CircleXIcon size={16} className="text-danger" /> : <Face state="failed" size={16} />}</div>
  </nav>;
}

const columns: [Variant, string, string][] = [
  ['today', 'Today', '30 px rows. Icons for state.'],
  ['two', 'A. Two lines (recommended)', '44 px rows. State in words, what it is doing, the agent.'],
  ['three', 'B. Three lines', '60 px when there is a branch: branch, plan step, line counts.'],
];

function Page() {
  const [shown, setShown] = useState<'all' | Variant>('all');
  return <main className="mx-auto grid w-fit gap-4 p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 text-title font-semibold">Thread rows</h1>
      <Segments label="Show" value={shown} onChange={setShown}
        options={[{ value: 'all', label: 'All' }, { value: 'today', label: 'Today' }, { value: 'two', label: 'A' }, { value: 'three', label: 'B' }]} />
    </header>
    <div className="flex flex-wrap items-start gap-6">
      {columns.filter(([variant]) => shown === 'all' || shown === variant).map(([variant, name, note]) => <section key={variant} className="grid w-[232px] content-start gap-2">
        <h2 className="m-0 text-ui font-semibold">{name}</h2>
        <p className="m-0 min-h-8 text-caption text-subtle">{note}</p>
        <Sidebar variant={variant} />
      </section>)}
    </div>
    <ul className="m-0 flex list-none flex-wrap gap-4 p-0 text-xs text-muted">
      {(['needs', 'failed', 'running', 'unread'] as const).map((state) => <li key={state} className="flex items-center gap-2"><Face state={state} />{words[state]}</li>)}
    </ul>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Page />);
