// The composer today beside a tidier one: the same box and chips, grouped by where the thread runs and how the agent works.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, BranchIcon, Button, FolderAddIcon, FolderIcon, FolderOpenIcon, HandIcon, IconButton, LaptopIcon, LightningIcon,
  ListChecksIcon, PencilIcon, PlusIcon, Segments, Select, ShieldWarningIcon, StopIcon, TriangleAlertIcon,
} from '../../src';
import './style.css';

const scenes = { new: 'New thread', worktree: 'Worktree', offline: 'Problem', running: 'Working', thread: 'Thread', narrow: 'Narrow' } as const;
type Scene = keyof typeof scenes;

const accessItems = [
  { value: 'ask', label: 'Ask', detail: 'Asks before editing or running', tone: 'neutral' as const, icon: <HandIcon /> },
  { value: 'edit', label: 'Accept edits', detail: 'Edits project files without asking', tone: 'violet' as const, icon: <PencilIcon /> },
  { value: 'auto', label: 'Auto', detail: 'The agent decides what to ask', tone: 'caution' as const, icon: <LightningIcon /> },
  { value: 'full', label: 'Full access', detail: 'Edits and runs anything without asking', tone: 'danger' as const, icon: <ShieldWarningIcon /> },
];
const places = [
  { value: 'local', label: 'Local', detail: 'Edits your files directly', icon: <FolderOpenIcon /> },
  { value: 'worktree', label: 'New worktree', detail: 'A separate copy on its own branch', icon: <FolderAddIcon /> },
  { value: 'mini', label: 'mac-mini', detail: 'Connected', icon: <LaptopIcon /> },
  { value: 'add', label: 'Add machine', detail: 'Pair another Mac', icon: <PlusIcon /> },
];

/** One line at the top of the box says what is different about this send, so the chips below never move. */
function Line({ tone = 'muted', children, action }: { tone?: 'muted' | 'caution'; children: React.ReactNode; action?: string }) {
  return <div role="status" className={`flex min-h-control items-center gap-2 border-0 border-b border-solid border-line px-3 text-xs ${tone === 'caution' ? 'text-caution' : 'text-muted'}`}>
    {tone === 'caution' && <TriangleAlertIcon size={12} />}
    <span className="min-w-0 flex-1">{children}</span>
    {action && <Button variant="ghost">{action}</Button>}
  </div>;
}

function Composer({ scene, today }: { scene: Scene; today?: boolean }) {
  const [access, setAccess] = useState('ask');
  const [place, setPlace] = useState(scene === 'worktree' ? 'worktree' : scene === 'offline' ? 'mini' : 'local');
  const running = scene === 'running';
  // Narrow, the proposed chips keep their icons and drop the words. Each keeps its name for tooltips and screen readers.
  const icons = scene === 'narrow' && !today;
  const words = icons ? 'sr-only' : '';
  const chips = icons ? '[&_.ui-chip]:px-2 [&_[data-slot=select-value]]:sr-only' : '';
  const placeName = places.find(({ value }) => value === place)!.label;
  const started = running || scene === 'thread';
  const note = scene === 'offline' ? <Line tone="caution" action="Retry">mac-mini is offline. Wake it, or run in Local.</Line>
    : place === 'worktree' && !started ? <Line>Starts from the last commit on main. 2 uncommitted files stay in Local.</Line>
    : running ? <Line action="Open">Step 2 of 4: Add worktree creation</Line> : null;
  const project = <Select label="Project" variant="outline" side="top" icon={<FolderIcon />} value="yokai" disabled={started}
    items={[{ value: 'yokai', label: 'yokai' }]} onValueChange={() => {}} />;
  const model = <span className="ui-chip text-ink" title="Claude Code · Opus · High">{icons ? 'Opus · High' : 'Claude Code · Opus · High'}</span>;
  const accessChip = <Select label="Access" variant="outline" side="top" align="end" value={access} items={accessItems} onValueChange={setAccess} />;
  return <div className="grid w-full min-w-0 gap-2">
    <div className="ui-squircle min-w-0 overflow-hidden rounded-surface border border-solid border-line bg-sidebar">
      {!today && note}
      <div className="flex items-end gap-2 p-2">
        <IconButton label="Add"><PlusIcon /></IconButton>
        <p className="min-h-8 min-w-0 flex-1 py-1.5 text-ui leading-5 text-subtle">{running ? 'Steer the agent' : started ? 'Reply' : 'Describe a task'}</p>
        {running ? <Button variant="danger" aria-label="Stop"><StopIcon /></Button>
          : <Button variant="secondary" aria-label="Send message" disabled={scene === 'offline'}><ArrowUpIcon /></Button>}
      </div>
    </div>
    {today && scene === 'offline' && <p className="flex items-center gap-1 px-2 text-xs text-caution"><TriangleAlertIcon size={12} />mac-mini is offline.</p>}
    {today && scene === 'worktree' && <p className="px-2 text-xs text-muted">Starts from the last commit on main.</p>}
    {today ? <div className="flex flex-wrap items-center gap-2 px-1">
      <span className="ui-chip"><LaptopIcon size={16} />{place === 'mini' ? 'mac-mini' : 'Local'}</span>
      {project}
      <span className="ui-chip">{place === 'worktree' ? <FolderAddIcon size={16} /> : <FolderOpenIcon size={16} />}{place === 'worktree' ? 'New worktree' : 'Project folder'}</span>
      <span className="ui-chip"><BranchIcon size={16} />main</span>
      <span className="flex-1" />{accessChip}{model}
    </div> : <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
      {/* Where it runs stays together, and so does how it works, when the row wraps. */}
      <div role="group" aria-label="Where it runs" className={`${chips} flex min-w-0 flex-wrap items-center gap-1`}>
        <span title="Project: yokai" className="flex">{project}</span>
        {started ? <span className="ui-chip" title="Local. A thread stays where it started"><FolderOpenIcon size={16} /><span className={words}>Local</span></span>
          : <span title={`Run in: ${placeName}`} className="flex"><Select label="Run in" variant="outline" side="top" value={place} items={places} onValueChange={(next) => { if (next !== 'add') setPlace(next); }} /></span>}
        <span className="ui-chip" title="Branch: main"><BranchIcon size={16} /><span className={words}>main</span></span>
      </div>
      <div role="group" aria-label="How it works" className={`${chips} ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1`}>
        {scene === 'thread' && <span className="ui-chip text-info" title="Plan mode"><ListChecksIcon size={16} /><span className={words}>Plan</span></span>}
        <span title={`Access: ${accessItems.find(({ value }) => value === access)!.label}`} className="flex">{accessChip}</span>{model}
      </div>
    </div>}
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('new');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid min-h-screen grid-cols-[minmax(0,1fr)] content-start gap-8 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">Composer</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Scene" value={scene} options={Object.entries(scenes).map(([value, label]) => ({ value: value as Scene, label }))} onChange={(next) => setScene(next as Scene)} /></div>
      <span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next as typeof theme)} /></div>
    {[true, false].map((today) => <section key={String(today)} className={`mx-auto grid w-full min-w-0 content-start gap-3 ${scene === 'narrow' ? 'max-w-sm' : 'max-w-3xl'}`}>
      <h2 className="ui-group-label">{today ? 'As planned now' : 'Proposed'}</h2>
      <Composer key={scene} scene={scene} today={today} />
    </section>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
