// The composer of a project with several folders: today, then two ways to show what the folders are.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, BranchIcon, Button, FolderIcon, FolderOpenIcon, HandIcon, IconButton, LaptopIcon, PlusIcon, Segments, TriangleAlertIcon,
} from '../../src';
import './style.css';

const scenes = { new: 'New thread', worktree: 'New worktree', thread: 'Thread', narrow: 'Narrow' } as const;
type Scene = keyof typeof scenes;
const kinds = { today: 'Today', chip: 'A: One folders chip', row: 'B: Folder row in the box' } as const;
type Kind = keyof typeof kinds;

/** The first folder is where the agent starts. Only its repository is copied for a worktree. */
const folders: { name: string; branch?: string; changes: number }[] = [
  { name: 'api', branch: 'main', changes: 2 },
  { name: 'web', branch: 'feat/checkout', changes: 0 },
  { name: 'design-notes', changes: 0 },
];

const chips = (labels: boolean) => labels ? '' : 'sr-only';

function Detail({ folder, index, worktree }: { folder: (typeof folders)[number]; index: number; worktree: boolean }) {
  if (worktree) return index === 0 ? <span className="shrink-0 text-xs text-info">Copied</span> : <span className="shrink-0 text-xs text-caution">Edited in place</span>;
  if (!folder.branch) return <span className="shrink-0 text-xs text-info">Initialize Git</span>;
  return <>
    {folder.changes > 0 && <span className="shrink-0 text-xs tabular-nums text-subtle">{folder.changes} changed</span>}
    <span className="flex min-w-0 items-center gap-1 font-mono text-xs text-muted"><BranchIcon size={12} /><span className="truncate">{folder.branch}</span></span>
  </>;
}

/** What the folders chip opens. A row with Git goes on to that folder's branches, as the branch picker does now. */
function FolderList({ worktree }: { worktree: boolean }) {
  return <div role="dialog" aria-label="Folders" className="ui-overlay-surface ui-edge w-80 max-w-full overflow-hidden rounded-overlay p-2 shadow-overlay">
    <p className="ui-group-label m-0 px-2 py-1">Folders</p>
    {folders.map((folder, index) => <button key={folder.name} type="button" className="flex w-full min-w-0 items-center gap-2 rounded-control border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised">
      <span className="grid w-4 shrink-0 place-items-center text-muted">{index === 0 ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}</span>
      <span className="grid min-w-0 flex-1">
        <span className="truncate font-mono text-xs">{folder.name}</span>
        {index === 0 && <span className="text-caption text-subtle">Agent starts here</span>}
      </span>
      <Detail folder={folder} index={index} worktree={worktree} />
    </button>)}
  </div>;
}

function Composer({ scene, kind }: { scene: Scene; kind: Kind }) {
  const [open, setOpen] = useState(kind === 'chip' && scene !== 'thread');
  const worktree = scene === 'worktree';
  const started = scene === 'thread';
  const labels = scene !== 'narrow' || kind === 'today';
  const note = !worktree ? null : kind === 'today'
    ? <>Starts from the last commit on main. 2 uncommitted files stay in Local.</>
    : <><TriangleAlertIcon size={12} />Only api is copied. web and design-notes are edited in place.</>;
  return <div className="grid w-full min-w-0 gap-2">
    {kind === 'chip' && open && <div className="min-w-0 ps-1"><FolderList worktree={worktree} /></div>}
    <div className="ui-squircle min-w-0 overflow-hidden rounded-surface border border-solid border-line bg-sidebar">
      {note && <p role="status" className={`m-0 flex min-h-control items-center gap-2 border-0 border-b border-solid border-line px-3 py-1 text-xs ${kind === 'today' ? 'text-muted' : 'text-caution'}`}>{note}</p>}
      {kind === 'row' && <div role="group" aria-label="Folders" className="flex min-w-0 items-center gap-1 overflow-x-auto border-0 border-b border-solid border-line p-2 [scrollbar-width:none]">
        {folders.map((folder, index) => <button key={folder.name} type="button" className="ui-chip shrink-0 hover:bg-raised">
          {index === 0 ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}
          <span className="font-mono text-ink">{folder.name}</span>
          {worktree ? <span className={index === 0 ? 'text-info' : 'text-caution'}>{index === 0 ? 'Copied' : 'In place'}</span>
            : folder.branch ? <span className={`font-mono ${chips(labels)}`}>{folder.branch}</span> : <span className={`text-info ${chips(labels)}`}>Initialize Git</span>}
          {!worktree && folder.changes > 0 && <span className="tabular-nums text-subtle">{folder.changes}</span>}
        </button>)}
      </div>}
      <div className="flex items-end gap-2 p-2">
        <IconButton label="Add"><PlusIcon size={16} /></IconButton>
        <p className="m-0 min-h-8 min-w-0 flex-1 py-1.5 text-ui leading-5 text-subtle">{started ? 'Reply' : 'Describe a task'}</p>
        <Button variant="secondary" aria-label="Send message"><ArrowUpIcon size={16} /></Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
      <div role="group" aria-label="Where it runs" className="flex min-w-0 flex-wrap items-center gap-1">
        <span className="ui-chip" title="Project: storefront"><FolderIcon size={16} />storefront</span>
        <span className="ui-chip" title={worktree ? 'Run in: New worktree' : 'Run in: Local'}><LaptopIcon size={16} /><span className={chips(labels)}>{worktree ? 'New worktree' : 'Local'}</span></span>
        {kind === 'today' && <span className="ui-chip" title="Branch 2 repositories"><BranchIcon size={16} /><span className={chips(labels)}>2 repositories</span></span>}
        {kind === 'chip' && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`ui-chip hover:bg-raised ${open ? 'bg-selected text-ink' : ''}`} title="3 folders">
          <FolderOpenIcon size={16} /><span className="font-mono text-ink">api</span>
          <span className={`flex items-center gap-1 font-mono ${chips(labels)}`}><BranchIcon size={12} />main</span>
          <span className="tabular-nums">+2</span>
        </button>}
      </div>
      <div role="group" aria-label="How it works" className="ms-auto flex items-center gap-1">
        <span className="ui-chip" title="Access: Ask"><HandIcon size={16} /><span className={chips(labels)}>Ask</span></span>
        <span className="ui-chip text-ink">{labels ? 'Claude Code · Opus · High' : 'Opus · High'}</span>
      </div>
    </div>
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('new');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid min-h-screen grid-cols-[minmax(0,1fr)] content-start gap-8 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">Composer with several folders</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Scene" value={scene} options={Object.entries(scenes).map(([value, label]) => ({ value: value as Scene, label }))} onChange={(next) => setScene(next as Scene)} /></div>
      <span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next as typeof theme)} /></div>
    {(Object.keys(kinds) as Kind[]).map((kind) => <section key={kind} className={`mx-auto grid w-full min-w-0 content-start gap-3 ${scene === 'narrow' ? 'max-w-sm' : 'max-w-3xl'}`}>
      <h2 className="ui-group-label">{kinds[kind]}</h2>
      <Composer key={scene} scene={scene} kind={kind} />
    </section>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
