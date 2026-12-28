// The Summary card, following the agent, under where it works. A keeps every part in view; B is one row per part, and the part that matters opens itself.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowRightIcon, BranchIcon, Button, ChevronDownIcon, CircleCheckIcon, CircleIcon, CircleXIcon, ClockIcon, Collapsible, CollapsiblePanel,
  CollapsibleTrigger, DiffIcon, FileTextIcon, FileTypeIcon, FolderIcon, FolderTypeIcon, TriangleAlertIcon, IconButton, LaptopIcon, PlayIcon, Progress,
  ProgressIndicator, ProgressTrack, Segments, SettingsIcon, Spinner, StopIcon, SummaryIcon, WorktreeIcon,
} from '../../src';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import cursorLogo from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import vscodeIcon from './vscode.png';
import xcodeIcon from './xcode.png';
import zedIcon from './zed.png';
import './style.css';

type Phase = 'new' | 'working' | 'waiting' | 'finished' | 'failed';
interface File { path: string; added: number; removed: number; made?: boolean }
interface Limit { name: string; used: number; detail: string }
interface Frame {
  phase: Phase; seconds: number; doing?: string; files: File[]; sources: string[];
  context: number; limits: Limit[]; uncommitted?: number; folders: { name: string; branch?: string }[]; worktree?: boolean;
}

const files: File[] = [
  { path: 'temp-folder.ts', added: 18, removed: 0, made: true }, { path: 'store.test.ts', added: 7, removed: 3 },
  { path: 'sample.test.ts', added: 4, removed: 4 }, { path: 'package.json', added: 1, removed: 1 },
];
const limits = (used: number): Limit[] => [{ name: '5-hour limit', used, detail: 'resets in 2h 10m' }, { name: 'Weekly limit', used: 38, detail: 'resets Thursday' }];
const base: Frame = { uncommitted: 3, phase: 'new', seconds: 0, files: [], sources: [], context: 0, limits: limits(41), folders: [{ name: 'yokai', branch: 'main' }] };
const at = (patch: Partial<Frame>): Frame => ({ ...base, folders: [{ name: 'yokai', branch: 'fix/flaky-session' }], worktree: true, phase: 'working', uncommitted: patch.files?.length ?? 0, ...patch });

/** One run from the first read to the end, as the card would see it. */
const run: Frame[] = [
  at({ seconds: 2, doing: 'Reading AGENTS.md', sources: ['AGENTS.md'], context: 9 }),
  at({ seconds: 9, doing: 'Reading store.ts', sources: ['AGENTS.md', 'store.ts'], context: 14 }),
  at({ seconds: 24, doing: 'Editing temp-folder.ts', files: files.slice(0, 1), sources: ['AGENTS.md', 'store.ts', 'session.ts'], context: 21 }),
  at({ seconds: 41, doing: 'Editing store.test.ts', files: files.slice(0, 2), sources: ['AGENTS.md', 'store.ts', 'session.ts'], context: 26 }),
  at({ seconds: 68, doing: 'Editing sample.test.ts', files: files.slice(0, 3), sources: ['AGENTS.md', 'store.ts', 'session.ts', 'sample.ts'], context: 31 }),
  at({ phase: 'waiting', seconds: 83, doing: 'Run pnpm test ten times?', files: files.slice(0, 3), sources: ['AGENTS.md', 'store.ts', 'session.ts', 'sample.ts'], context: 33 }),
  at({ seconds: 96, doing: 'Running pnpm test', files: files.slice(0, 3), sources: ['AGENTS.md', 'store.ts', 'session.ts', 'sample.ts'], context: 34 }),
  at({ phase: 'finished', seconds: 134, files, sources: ['AGENTS.md', 'store.ts', 'session.ts', 'sample.ts'], context: 38 }),
];
const longRun = at({
  seconds: 754, doing: 'Editing use-workspace-changes-with-a-very-long-descriptive-name.test.tsx',
  files: Array.from({ length: 12 }, (_, index) => ({ path: index ? `caller-${index}.ts` : 'use-workspace-changes-with-a-very-long-descriptive-name.test.tsx', added: 120 - index * 9, removed: index * 4 })),
  sources: Array.from({ length: 9 }, (_, index) => `source-${index + 1}.ts`), context: 71,
  folders: [{ name: 'storefront', branch: 'feature/split-the-session-store-into-two' }, { name: 'design-notes' }], worktree: false,
});
const states = {
  new: { label: 'New thread', frame: base }, working: { label: 'Working', frame: run[3]! }, waiting: { label: 'Needs you', frame: run[5]! },
  finished: { label: 'Finished', frame: run[7]! },
  failed: { label: 'Failed', frame: { ...run[4]!, phase: 'failed' as const, doing: 'Claude Code stopped: the connection was lost.' } },
  limit: { label: 'Limit near', frame: { ...run[3]!, context: 84, limits: limits(93) } }, long: { label: 'Long', frame: longRun },
  loose: { label: 'New, no project', frame: { ...base, folders: [], uncommitted: undefined } },
};
type StateName = keyof typeof states;

const clock = (seconds: number) => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
const tone = (used: number) => used >= 95 ? { text: 'text-danger', fill: 'bg-danger' } : used >= 80 ? { text: 'text-caution', fill: 'bg-caution' } : { text: 'text-ink', fill: 'bg-muted' };
const phases = {
  new: { text: 'Not started', color: 'text-subtle', icon: <CircleIcon size={16} /> },
  working: { text: 'Working', color: 'text-ink', icon: <Spinner /> },
  waiting: { text: 'Needs you', color: 'text-caution', icon: <TriangleAlertIcon size={16} /> },
  finished: { text: 'Finished', color: 'text-positive', icon: <CircleCheckIcon size={16} /> },
  failed: { text: 'Failed', color: 'text-danger', icon: <CircleXIcon size={16} /> },
} satisfies Record<Phase, { text: string; color: string; icon: ReactNode }>;

const row = 'flex min-h-7 w-full min-w-0 items-center gap-2 px-2 py-1 text-start text-ui';
const press = `${row} h-auto min-h-7! justify-start gap-2! rounded-control px-2! py-1! font-normal! whitespace-normal! hover:bg-selected`;

function Icon({ children, className = 'text-subtle' }: { children: ReactNode; className?: string }) {
  return <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center ${className}`}>{children}</span>;
}
function Reveal({ shown, children }: { shown: boolean; children: ReactNode }) {
  return <div className="reveal" data-shown={shown || undefined}><div>{children}</div></div>;
}
function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="flex shrink-0 gap-1 text-xs font-medium tabular-nums"><span className="text-positive">+{added}</span>{removed > 0 && <span className="text-danger">−{removed}</span>}</span>;
}
const totals = (list: File[]) => ({ added: list.reduce((sum, file) => sum + file.added, 0), removed: list.reduce((sum, file) => sum + file.removed, 0) });

/** The newest edit comes first while the agent works, so the row that changed is the one on top. */
function Files({ frame }: { frame: Frame }) {
  const [all, setAll] = useState(false);
  const live = frame.phase === 'working' || frame.phase === 'waiting';
  const list = live && frame !== longRun ? [...frame.files].reverse() : frame.files;
  const shown = all ? list : list.slice(0, 3);
  return <ul className="m-0 list-none p-0">
    {shown.map((file, index) => <li key={file.path} className={live && !index ? 'live-file rounded-control' : undefined}>
      <Button className={press} title={`Open in Changes: ${file.path}`}>
        <Icon><FileTypeIcon path={file.path} /></Icon><span className="min-w-0 flex-1 wrap-anywhere">{file.path}</span>
        {file.made && <span className="shrink-0 text-caption text-positive">New</span>}<Counts {...file} />
      </Button></li>)}
    <Rest count={list.length - 3} all={all} onToggle={() => setAll(!all)} />
  </ul>;
}
function Rest({ count, all, onToggle }: { count: number; all: boolean; onToggle(): void }) {
  if (count <= 0) return null;
  return <li><Button className={`${press} text-xs! text-muted`} aria-expanded={all} onClick={onToggle}>
    <Icon><ChevronDownIcon size={12} className={`motion-safe:transition-transform ${all ? 'rotate-180' : ''}`} /></Icon>{all ? 'Show fewer' : `${count} more`}</Button></li>;
}
function Sources({ frame }: { frame: Frame }) {
  const [all, setAll] = useState(false);
  return <ul className="m-0 list-none p-0">
    {(all ? frame.sources : frame.sources.slice(0, 3)).map((path) => <li key={path}><Button className={press}><Icon><FileTypeIcon path={path} /></Icon><span className="min-w-0 flex-1 wrap-anywhere">{path}</span></Button></li>)}
    <Rest count={frame.sources.length - 3} all={all} onToggle={() => setAll(!all)} />
  </ul>;
}
function Review({ count }: { count: number }) {
  return <Button className={press}><Icon className={count ? 'text-caution' : 'text-positive'}>{count ? <DiffIcon size={16} /> : <CircleCheckIcon size={16} />}</Icon>
    <span className="min-w-0 flex-1 tabular-nums">{count ? `Review ${count} uncommitted ${count === 1 ? 'file' : 'files'}` : 'Everything is committed'}</span>{count > 0 && <ArrowRightIcon size={12} className="shrink-0 text-subtle" />}</Button>;
}

const measures = (frame: Frame): Limit[] => [...(frame.context ? [{ name: 'Context', used: frame.context, detail: `${frame.context * 2}K of 200K` }] : []), ...frame.limits];
const tightest = (frame: Frame) => [...measures(frame)].sort((a, b) => b.used - a.used)[0]!;
/** The one worth showing shut: whatever is nearly used, else the context. */
const headline = (frame: Frame) => tightest(frame).used >= 80 ? tightest(frame) : measures(frame)[0]!;
function Measures({ frame }: { frame: Frame }) {
  return <div className="grid gap-2 px-2 pt-1 text-xs text-muted tabular-nums">
    {measures(frame).map(({ name, used, detail }) => <div key={name} className="grid gap-1">
      <p className="m-0 flex flex-wrap items-baseline gap-x-2"><span className="text-ink">{name}</span><span className="text-subtle">{detail}</span>
        <span className={`ms-auto font-medium ${tone(used).text}`}>{used}% used</span></p>
      <Progress aria-label={`${name} used`} value={used} className="block min-w-0"><ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge">
        <ProgressIndicator className={`block h-full rounded-sm motion-safe:transition-[width] ${tone(used).fill}`} style={{ width: `${used}%` }} /></ProgressTrack></Progress>
    </div>)}
  </div>;
}
function Ring({ used }: { used: number }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 -rotate-90 ${used >= 80 ? tone(used).text : 'text-muted'}`} fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="8" cy="8" r="6" className="opacity-25" />{used > 0 && <circle cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${used} 100`} className="motion-safe:transition-all" />}</svg>;
}

const editors = [
  { id: 'vscode', name: 'VS Code', icon: vscodeIcon }, { id: 'cursor', name: 'Cursor', icon: cursorLogo }, { id: 'zed', name: 'Zed', icon: zedIcon }, { id: 'xcode', name: 'Xcode', icon: xcodeIcon },
];
const mark = (src: string, id: string) => <img src={src} alt="" width={16} height={16} className={`size-4 object-contain ${id === 'cursor' ? 'logo-light' : ''}`} />;

/** Opens the work in the editor last used. Another chosen from the menu opens it there and is kept. */
function OpenIn({ frame, editor, onEditor }: { frame: Frame; editor: string; onEditor(id: string): void }) {
  const chosen = editors.find(({ id }) => id === editor)!;
  const count = frame.folders.length;
  if (!count) return null;
  return <div className="flex items-center rounded-control">
    <Button className={`${press} min-w-0 flex-1!`}><Icon>{mark(chosen.icon, chosen.id)}</Icon><span className="min-w-0 flex-1">{count > 1 ? `Open ${count} folders in ${chosen.name}` : `Open in ${chosen.name}`}</span></Button>
    <ActionMenu label="Choose editor" trigger={<ChevronDownIcon size={12} className="text-subtle" />} onAction={(value) => { if (editors.some(({ id }) => id === value)) onEditor(value); }} items={[
      ...editors.map(({ id, name, icon }) => ({ value: id, label: name, icon: mark(icon, id), checked: id === editor })),
      { value: 'folder', label: 'Show in Finder', icon: <FolderIcon size={16} />, separated: true },
      { value: 'settings', label: 'Editor settings', icon: <SettingsIcon size={16} /> },
    ]} />
  </div>;
}

function Place({ frame }: { frame: Frame }) {
  return <ul aria-label="Environment" className="m-0 list-none p-0">
    <li className={row}><Icon><img src={claudeLogo} alt="" width={16} height={16} /></Icon><span className="min-w-0 flex-1 wrap-anywhere">Claude Code</span><span className="shrink-0 text-xs text-subtle">Opus 5.6</span></li>
    {frame.folders.map(({ name, branch }, index) => <li key={name} className={row}><Icon><FolderTypeIcon path={name} /></Icon><span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
      <span className="flex min-w-0 max-w-[60%] shrink-0 items-center gap-1 text-xs text-subtle" title={branch && `${frame.worktree && !index ? 'Worktree' : 'Branch'} ${branch}`}>
        {branch ? <>{frame.worktree && !index ? <WorktreeIcon size={12} className="shrink-0" /> : <BranchIcon size={12} className="shrink-0" />}<code className="min-w-0 truncate bg-transparent p-0 font-mono text-caption text-muted">{branch}</code></> : 'Not in Git'}</span></li>)}
  </ul>;
}

/** A part that opens. It follows the agent until it is pressed, and follows again when the agent's state changes. */
function Part({ icon, label, value, follow, phase, children }: { icon: ReactNode; label: string; value: ReactNode; follow: boolean; phase: string; children: ReactNode }) {
  const [chosen, setChosen] = useState<{ phase: string; open: boolean }>();
  const open = chosen?.phase === phase ? chosen.open : follow;
  return <Collapsible open={open} onOpenChange={(next) => setChosen({ phase, open: next })}>
    <CollapsibleTrigger type="button" className={`${row} group cursor-pointer rounded-control border-0 bg-transparent text-ink hover:bg-selected`}>
      <Icon>{icon}</Icon><span className="shrink-0 font-medium">{label}</span>
      <span className="ms-auto flex min-w-0 items-center gap-1 text-xs text-muted tabular-nums">{value}</span>
      <ChevronDownIcon size={12} className="shrink-0 text-subtle motion-safe:transition-transform group-aria-expanded:rotate-180" />
    </CollapsibleTrigger>
    <CollapsiblePanel><div className="pb-2">{children}</div></CollapsiblePanel>
  </Collapsible>;
}

/** What the agent is doing, or how it ended: one icon, the state, and the time. */
function Now({ frame, seconds }: { frame: Frame; seconds: number }) {
  const phase = phases[frame.phase];
  return <div className={row}>
    <Icon className={phase.color}>{phase.icon}</Icon>
    <span key={frame.phase} className={`swap font-semibold ${phase.color}`}>{phase.text}</span>
    <span className="ms-auto flex items-center gap-1 text-xs text-subtle tabular-nums"><ClockIcon size={12} />{clock(seconds)}</span>
  </div>;
}
function Detail({ frame }: { frame: Frame }) {
  if (!frame.doing) return null;
  if (frame.phase === 'working') return <p key={frame.doing} className="swap m-0 px-2 pb-1 ps-8 text-xs text-muted wrap-anywhere">{frame.doing}</p>;
  return <Button className={`${press} items-start!`}><Icon>{null}</Icon><span className="min-w-0 flex-1 wrap-anywhere">{frame.doing}</span><span className="flex shrink-0 items-center gap-1 text-xs text-muted">{frame.phase === 'waiting' ? 'Answer' : 'Show'}<ArrowRightIcon size={12} /></span></Button>;
}

interface CardProps { frame: Frame; seconds: number; editor: string; onEditor(id: string): void }
function CardA({ frame, seconds, editor, onEditor }: CardProps) {
  const { phase } = frame;
  const started = phase !== 'new';
  const over = phase === 'finished' || phase === 'failed';
  const most = headline(frame);
  const place = <><Place frame={frame} />{!started && frame.uncommitted !== undefined && <Review count={frame.uncommitted} />}<OpenIn frame={frame} editor={editor} onEditor={onEditor} /></>;
  return <>
    <div className="pb-2">{place}</div>
    <Reveal shown={started}><section aria-label="Now" className="rule-t py-2">
      <Now frame={frame} seconds={seconds} />
      <Detail frame={frame} />
    </section></Reveal>
    <Reveal shown={frame.files.length > 0}><section aria-label="Changes" className="rule-t py-2">
      <h3 className="m-0 flex h-6 items-center px-2 text-caption font-semibold text-subtle">Changes<span className="ms-auto"><Counts {...totals(frame.files)} /></span></h3>
      <Files frame={frame} />
      <Reveal shown={over}><Review count={frame.uncommitted ?? 0} /></Reveal>
    </section></Reveal>
    <div className="rule-t pt-2">
      <Reveal shown={frame.sources.length > 0}><Part icon={<FileTextIcon size={16} />} label="Sources" value={`${frame.sources.length} read`} follow={phase === 'working' && !frame.files.length} phase={`${phase}${frame.files.length > 0}`}><Sources frame={frame} /></Part></Reveal>
      <Part icon={<Ring used={most.used} />} label={most.name} value={<span className={most.used >= 80 ? tone(most.used).text : ''}>{most.used}% used</span>} follow={most.used >= 80} phase={String(most.used >= 80)}><Measures frame={frame} /></Part>
    </div>
  </>;
}

function CardB({ frame, seconds, editor, onEditor }: CardProps) {
  const { phase } = frame;
  const started = phase !== 'new';
  const most = headline(frame);
  const near = most.used >= 80;
  const over = phase === 'finished' || phase === 'failed';
  return <>
    <Part icon={<LaptopIcon size={16} />} label="Environment" value={<span className="min-w-0 truncate">{frame.worktree ? 'Worktree' : 'Local'}</span>} follow={!started} phase={String(started)}><Place frame={frame} />{!started && frame.uncommitted !== undefined && <Review count={frame.uncommitted} />}</Part>
    <OpenIn frame={frame} editor={editor} onEditor={onEditor} />
    <Reveal shown={started}><Now frame={frame} seconds={seconds} /><Detail frame={frame} /></Reveal>
    <Reveal shown={frame.files.length > 0}><Part icon={<DiffIcon size={16} />} label="Changes" value={<>{frame.files.length} {frame.files.length === 1 ? 'file' : 'files'}<Counts {...totals(frame.files)} /></>} follow={!near || over} phase={`${over}${near}`}>
      <Files frame={frame} /><Review count={frame.uncommitted ?? 0} /></Part></Reveal>
    <Reveal shown={frame.sources.length > 0}><Part icon={<FileTextIcon size={16} />} label="Sources" value={`${frame.sources.length} read`} follow={false} phase=""><Sources frame={frame} /></Part></Reveal>
    <Part icon={<Ring used={most.used} />} label="Usage" value={<span className={near ? tone(most.used).text : ''}>{most.name} {most.used}%</span>} follow={near} phase={String(near)}><Measures frame={frame} /></Part>
  </>;
}

const designs = [{ value: 'a', label: 'A · All in view' }, { value: 'b', label: 'B · One open' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;

function App() {
  const [design, setDesign] = useState<'a' | 'b'>('a');
  const [state, setState] = useState<StateName>('working');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [open, setOpen] = useState(true);
  const [playing, setPlaying] = useState<number>();
  const frame = playing === undefined ? states[state].frame : run[playing]!;
  const [editor, setEditor] = useState('vscode');
  const [extra, setExtra] = useState(0);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    setExtra(0);
    if (frame.phase !== 'working') return;
    const timer = setInterval(() => setExtra((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [frame]);
  useEffect(() => {
    if (playing === undefined) return;
    const timer = setTimeout(() => {
      if (playing < run.length - 1) setPlaying(playing + 1);
      else { setPlaying(undefined); setState('finished'); }
    }, frame.phase === 'waiting' ? 3200 : 2200);
    return () => clearTimeout(timer);
  }, [playing, frame.phase]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <div className="max-w-full overflow-x-auto"><Segments label="State" value={playing === undefined ? state : frame.phase} options={Object.entries(states).map(([value, { label }]) => ({ value: value as StateName, label }))} onChange={(next) => { setPlaying(undefined); setState(next); }} /></div>
      <Button variant="secondary" onClick={() => setPlaying(playing === undefined ? 0 : undefined)}>{playing === undefined ? <PlayIcon size={16} /> : <StopIcon size={16} />}{playing === undefined ? 'Play a run' : 'Stop'}</Button>
      <span className="ms-auto"><Segments label="Theme" value={theme} options={themes} onChange={setTheme} /></span>
    </header>
    <div className="workspace-header flex items-center justify-between px-3"><h1 className="m-0 min-w-0 truncate text-ui font-semibold">{frame.phase === 'new' ? 'New thread' : 'Fix flaky session test'}</h1>
      <IconButton label="Summary" side="bottom" aria-expanded={open} aria-controls="summary" data-open={open || undefined} dot={!open && frame.phase === 'waiting' ? 'caution' : undefined} onClick={() => setOpen(!open)}><SummaryIcon size={16} /></IconButton></div>
    <div className="demo-main relative min-h-0">
      <div className={`demo-chat grid h-full gap-3 overflow-auto p-6 text-chat ${frame.phase === 'new' ? 'content-center' : 'content-start'}`} data-beside={open || undefined}>
        {frame.phase === 'new' ? <div className="mx-auto grid w-full max-w-152 gap-2">
          <h2 className="m-0 pb-4 text-center text-xl font-semibold">Start a conversation</h2>
          <Button variant="secondary" className="w-fit" aria-label="Project" onClick={() => setState(state === 'loose' ? 'new' : 'loose')}><FolderIcon size={16} />{frame.folders[0]?.name ?? 'No project'}</Button>
          <p className="m-0 rounded-surface bg-raised px-4 py-3 text-muted">Describe a task</p>
        </div> : <>
          <p className="m-0 max-w-[80%] justify-self-end rounded-surface bg-raised px-3 py-2">The session test fails one run in five. Find out why and fix it.</p>
          <p className="m-0 text-muted">Two tests share one database file, so whichever runs second can see the first one’s rows. I’ll give each test its own temporary folder.</p>
        </>}
      </div>
      <section id="summary" aria-label="Summary" className="summary-card" hidden={!open} inert={!open}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}>
        <div className="min-h-0 overflow-y-auto overscroll-contain">{design === 'a' ? <CardA key="a" frame={frame} seconds={frame.seconds + extra} editor={editor} onEditor={setEditor} /> : <CardB key="b" frame={frame} seconds={frame.seconds + extra} editor={editor} onEditor={setEditor} />}</div>
      </section>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
