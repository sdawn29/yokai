// A project with several folders: one folder row wherever they are listed, and every folder's changes in one list.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Command, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import {
  ActionMenu, ArrowDownIcon, ArrowUpIcon, BaseButton, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, ChevronLeftIcon, ChevronRightIcon, DiffIcon,
  EllipsisIcon, FileTypeIcon, FilesPanelIcon, FoldAllIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, ForkIcon, GlobeIcon, HandIcon, IconButton, LaptopIcon, LayersIcon, MessageIcon,
  Notice, PageGroup, PageHeading, PlusIcon, SearchIcon, StatusLabel, Segments, SettingsIcon, StopIcon, Textarea, TextField, Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel, UnfoldAllIcon, XIcon,
} from '../../src';
import { branches, folders as fewFolders, manyFolders, projects, worktreeFolders, worktreeName } from './data';
import type { File, Folder, Project } from './data';
import './style.css';

/** Two for the shared icons once approved. Their markup is Solar's own, since the mock build carries only the glyphs the shared icons name. */
const solarIcon = (body: string) => () => <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" className="shrink-0"
  dangerouslySetInnerHTML={{ __html: body }} />;
/** A folder on a branch of its own. The folder with a plus stays for adding folders. */
const WorktreeIcon = solarIcon(/* folder-git */ '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5"><path d="M11 4L10.4497 3.44975C10.1763 3.17633 10.0396 3.03961 9.89594 2.92051C9.27652 2.40704 8.51665 2.09229 7.71557 2.01738C7.52976 2 7.33642 2 6.94975 2C6.06722 2 5.62595 2 5.25839 2.06935C3.64031 2.37464 2.37464 3.64031 2.06935 5.25839C2 5.62595 2 6.06722 2 6.94975V14C2 17.7712 2 19.6569 3.17157 20.8284C4.34315 22 6.22876 22 10 22H14C17.7712 22 19.6569 22 20.8284 20.8284C22 19.6569 22 17.7712 22 14V11.7979C22 9.16554 22 7.84935 21.2305 6.99383C21.1598 6.91514 21.0849 6.84024 21.0062 6.76946C20.1506 6 18.8345 6 16.2021 6H15.8284C14.6747 6 14.0979 6 13.5604 5.84678C13.2651 5.7626 12.9804 5.64471 12.7121 5.49543C12.2237 5.22367 11.8158 4.81578 11 4Z"/><path d="M10.8842 11.3039C10.8842 11.8024 10.4801 12.2065 9.98165 12.2065C9.48319 12.2065 9.0791 11.8024 9.0791 11.3039C9.0791 10.8055 9.48319 10.4014 9.98165 10.4014C10.4801 10.4014 10.8842 10.8055 10.8842 11.3039Z"/><path d="M14.9213 12.3869C14.9213 12.8854 14.5172 13.2895 14.0188 13.2895C13.5203 13.2895 13.1162 12.8854 13.1162 12.3869C13.1162 11.8885 13.5203 11.4844 14.0188 11.4844C14.5172 11.4844 14.9213 11.8885 14.9213 12.3869Z"/><path d="M10.8842 16.719C10.8842 17.2174 10.4801 17.6215 9.98165 17.6215C9.48319 17.6215 9.0791 17.2174 9.0791 16.719C9.0791 16.2205 9.48319 15.8164 9.98165 15.8164C10.4801 15.8164 10.8842 16.2205 10.8842 16.719Z"/><path d="M9.98193 15.8164L9.98193 12.2062"/><path d="M14.0189 13.29C14.0189 14.1342 13.2136 14.5866 11.9992 14.5866C10.7849 14.5866 9.98193 14.9777 9.98193 15.8172"/></g>');
const MergeIcon = solarIcon(/* git-merge */ '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M8 5C8 6.6569 6.6569 8 5 8C3.3431 8 2 6.6569 2 5C2 3.3431 3.3431 2 5 2C6.6569 2 8 3.3431 8 5Z"/><path d="M22 19C22 20.6569 20.6569 22 19 22C17.3431 22 16 20.6569 16 19C16 17.3431 17.3431 16 19 16C20.6569 16 22 17.3431 22 19Z"/><path d="M5 8V22"/><path d="M5 8C5 14.5 9.5 19 16 19"/></g>');

const scenes = { composer: 'Composer', changes: 'Changes', worktree: 'Worktree changes', project: 'Project page', create: 'New project', sidebar: 'Sidebar card' } as const;
type Scene = keyof typeof scenes;
const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
const base = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const directory = (path: string) => path.slice(0, path.lastIndexOf('/'));

function FolderMark({ first }: { first: boolean }) {
  return <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-muted">{first ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}</span>;
}

const isTwin = (folder: Folder, folders: Folder[]) => folders.some(({ id, name }) => id !== folder.id && name === folder.name);
const titleOf = (folder: Folder, folders: Folder[]) => isTwin(folder, folders) ? `${folder.name} in ${folder.parent}` : folder.name;

/** A folder's name, with its parent only when another folder has the same name. */
function FolderName({ folder, folders }: { folder: Folder; folders: Folder[] }) {
  return <span className="min-w-0 truncate">{folder.name}{isTwin(folder, folders) && <span className="text-xs font-normal text-subtle"> in {folder.parent}</span>}</span>;
}
/** Where agents start, and the default folder for a terminal. */
const Primary = () => <span className="shrink-0 text-xs font-normal text-subtle">Primary</span>;

/** Branch and uncommitted files, the same words in the same order everywhere. */
function GitFacts({ folder }: { folder: Folder }) {
  if (!folder.branch) return <span className="shrink-0 text-xs text-subtle">No Git</span>;
  return <span className="flex min-w-0 items-center gap-3 text-xs text-subtle">
    {folder.files.length > 0 && <span className="shrink-0 tabular-nums text-muted">{folder.files.length} changed</span>}
    <span className="flex min-w-0 items-center gap-1"><BranchIcon size={12} className="shrink-0" /><span title={folder.branch} className="min-w-0 truncate font-mono">{folder.branch}</span></span>
  </span>;
}

/* Composer */

const option = 'flex min-h-control min-w-0 cursor-pointer items-center gap-2 rounded-control px-2 text-ui data-highlighted:bg-raised';

const popup = 'ui-overlay-surface ui-popup-motion ui-edge z-50 flex max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-overlay p-0 shadow-overlay';
/** One half of the joined project chip. */
const half = 'ui-press inline-flex h-full min-w-0 items-center gap-2 border-0 bg-transparent px-3 text-xs font-medium text-muted enabled:hover:bg-raised data-open:bg-selected';

/** A project's name, with where its folder is only when another project has the same name. */
function ProjectName({ project }: { project: Project }) {
  const twin = projects.some(({ id, name }) => id !== project.id && name === project.name);
  return <span className="min-w-0 truncate">{project.name}{twin && <span className="text-xs font-normal text-subtle"> in {project.folders[0]!.parent}</span>}</span>;
}

/** The project, found by name or by one of its folders. */
function ProjectPicker({ project, alone, onChoose }: { project?: Project; alone: boolean; onChoose(id?: string): void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const found = projects.filter(({ name, folders }) => [name, ...folders.flatMap((folder) => [folder.name, folder.parent])].some((text) => text.toLowerCase().includes(wanted)));
  const groups = wanted ? [['Projects', found]] as const : [['Recent', found.filter(({ recent }) => recent)], ['All projects', found.filter(({ recent }) => !recent)]] as const;
  const choose = (id?: string) => { setOpen(false); onChoose(id); };
  const icon = (glyph: ReactNode) => <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-muted">{glyph}</span>;
  return <Popover presentation="auto" open={open} onOpenChange={(next) => { setQuery(''); setOpen(next); }}>
    <PopoverTrigger type="button" aria-label={`Project: ${project?.name ?? 'No project'}`} className={`${half} ${alone ? 'rounded-control' : 'rounded-s-control'}`}>
      <FolderIcon size={16} className="shrink-0" /><span className={`max-w-40 truncate ${project ? 'text-ink' : ''}`}>{project ? <ProjectName project={project} /> : 'No project'}</span>
    </PopoverTrigger>
    <PopoverContent side="top" align="start" sideOffset={8} collisionPadding={12} initialFocus="#find-project" className={`${popup} w-80`}>
      <PopoverTitle className="sr-only">Choose a project</PopoverTitle>
      <Command filter={false} query={query} onQueryChange={setQuery} className="flex w-full flex-col border-0 bg-transparent">
        <div className="rule-b ui-focus-proxy flex h-9 shrink-0 items-center gap-2 px-3"><SearchIcon size={16} className="shrink-0 text-subtle" />
          <CommandInput id="find-project" aria-label="Find a project or folder" placeholder="Find a project or folder" autoComplete="off" className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" /></div>
        <CommandList aria-label="Projects" className="max-h-none overflow-visible p-0">
          <div role="presentation" className="max-h-56 overflow-y-auto p-2">
          {groups.map(([label, list]) => list.length > 0 && <div key={label} role="presentation">
            <p aria-hidden="true" className="m-0 px-2 py-1 text-caption font-semibold text-subtle">{label}</p>
            {list.map((entry) => {
              const inside = wanted && !entry.name.toLowerCase().includes(wanted) ? entry.folders.find(({ name }) => name.toLowerCase().includes(wanted))?.name : undefined;
              return <CommandItem key={entry.id} value={entry.id} label={entry.name} className={option} onSelect={() => choose(entry.id)}>
                {icon(<FolderIcon size={16} />)}<span className="flex min-w-0 flex-1"><ProjectName project={entry} /></span>
                {(inside || entry.folders.length > 1) && <span className="shrink-0 text-xs text-subtle">{inside ? `has ${inside}` : count(entry.folders.length, 'folder')}</span>}
                <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{entry.id === project?.id && <CheckIcon size={16} />}</span>
              </CommandItem>;
            })}
          </div>)}
          {!found.length && <p role="status" className="m-0 px-2 py-1 text-xs text-muted">No projects match</p>}
          </div>
          <div role="presentation" className="rule-t p-2">
            <CommandItem value="none" label="No project" className={option} onSelect={() => choose()}>{icon(<FolderIcon size={16} />)}<span className="min-w-0 flex-1">No project</span>
              <span className="text-xs text-subtle">Starts in an empty folder</span><span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{!project && <CheckIcon size={16} />}</span></CommandItem>
            <CommandItem value="new" label="New project" className={option} onSelect={() => setOpen(false)}>{icon(<FolderAddIcon size={16} />)}<span>New project</span></CommandItem>
            {project && <CommandItem value="edit" label={`Edit ${project.name}`} className={option} onSelect={() => setOpen(false)}>{icon(<SettingsIcon size={16} />)}<span className="min-w-0 truncate">Edit {project.name}</span></CommandItem>}
          </div>
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}

/** The second half: the branch of a single folder, or the folders of several. */
function FoldersHalf({ folders, projectName, worktree, narrow, thread = false }: { folders: Folder[]; projectName?: string; worktree: boolean; narrow: boolean; /** Started, with its agent working. Its project cannot change, so this stands alone. */ thread?: boolean }) {
  const single = folders.length === 1 ? folders[0] : undefined;
  // Before it starts there is nothing to say about a copy but that it will be made.
  const planned = worktree && !thread;
  const [inside, setInside] = useState(single?.id);
  const changed = folders.reduce((total, { files }) => total + files.length, 0);
  const chosen = folders.find(({ id }) => id === inside);
  return <Popover presentation="auto" onOpenChange={() => setInside(single?.id)}>
    <PopoverTrigger type="button" aria-label={single ? `Branch ${single.branch}` : `${count(folders.length, 'folder')}, ${folders[0]!.name} is primary, ${changed} changed`}
      className={thread ? 'ui-press ui-chip enabled:hover:bg-raised data-open:bg-selected' : `${half} rounded-e-control border-s! border-solid! border-line!`}>
      {thread && !single && <FolderOpenIcon size={16} className="shrink-0" />}
      {single ? <><BranchIcon size={16} className="shrink-0" /><span className="max-w-40 truncate font-mono">{single.branch}</span></> : projectName === folders[0]!.name ? <span className="shrink-0">{count(folders.length, 'folder')}</span>
        : <span className="flex min-w-0 gap-1"><span title={folders[0]!.name} className="max-w-32 truncate text-ink">{folders[0]!.name}</span><span className="shrink-0">and {folders.length - 1} more</span></span>}
      {!planned && !narrow && changed > 0 && <span className="shrink-0 text-subtle tabular-nums">{changed} changed</span>}
    </PopoverTrigger>
    <PopoverContent side="top" align="start" sideOffset={8} collisionPadding={12}
      className={`${popup} w-96`}>
      <PopoverTitle className="sr-only">Folders</PopoverTitle>
      {inside && !single && <div className="rule-b flex h-9 shrink-0 items-center gap-2 px-1">
        <IconButton label="Back to folders" onClick={() => setInside(undefined)}><ChevronLeftIcon size={16} /></IconButton>
        <span className="min-w-0 truncate text-ui font-semibold">{chosen && <FolderName folder={chosen} folders={folders} />}</span>
      </div>}
      <Command key={inside ?? 'folders'} filter={false} className="flex w-full flex-col border-0 bg-transparent">
        <CommandInput aria-label={inside ? 'Branches' : 'Folders'} readOnly className="sr-only" />
        <CommandList aria-label={chosen ? `Branches in ${titleOf(chosen, folders)}` : 'Folders'} className="max-h-64 overflow-y-auto p-2">
          {inside ? branches.map((name) => {
            const current = chosen?.branch === name;
            return <CommandItem key={name} value={name} label={name} className={option} onSelect={() => setInside(single?.id)}>
              <span className="grid size-4 shrink-0 place-items-center">{current && <CheckIcon size={16} />}</span><span className="min-w-0 flex-1 truncate font-mono text-xs">{name}</span>
            </CommandItem>;
          }) : folders.map((folder, index) => <CommandItem key={folder.id} value={folder.id} label={titleOf(folder, folders)} className={option}
            onSelect={() => { if (folder.branch && !worktree && !thread) setInside(folder.id); }}>
            <FolderMark first={index === 0} />
            <span className="flex max-w-3/5 shrink-0 items-center gap-2"><FolderName folder={folder} folders={folders} />
              {index === 0 && <Primary />}</span><span className="flex-1" />
            {planned || (worktree && !folder.branch) ? <span className={`shrink-0 text-xs ${folder.branch ? 'text-info' : 'text-caution'}`}>{folder.branch ? 'Copied' : 'Edited in place'}</span>
              : folder.branch ? <GitFacts folder={folder} /> : <span className="shrink-0 text-xs text-info">Initialize Git</span>}
            {!worktree && !thread && <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-subtle">{folder.branch && <ChevronRightIcon size={12} />}</span>}
          </CommandItem>)}
        </CommandList>
      </Command>
      {thread && <p role="status" className="rule-t m-0 px-4 py-2 text-xs text-muted">Stop the agent to switch branch</p>}
    </PopoverContent>
  </Popover>;
}

function TodayRow({ folders }: { folders: Folder[] }) {
  return <div className="rule-b flex min-w-0 items-center gap-1 overflow-x-auto p-2">
    {folders.map((folder, index) => <span key={folder.id} className="ui-chip shrink-0"><FolderMark first={index === 0} /><span className="font-mono text-ink">{folder.name}</span>
      {folder.branch ? <span className="font-mono">{folder.branch}</span> : <span className="text-info">Initialize Git</span>}
      {folder.files.length > 0 && <span className="tabular-nums text-subtle">{folder.files.length}</span>}</span>)}
  </div>;
}

/** Project and folders read as one thing with two places to press. A folder without Git has nothing to show in the second. */
function ProjectChip({ project, onChoose, ...rest }: { project?: Project; onChoose(id?: string): void; worktree: boolean; narrow: boolean }) {
  const second = project && (project.folders.length > 1 || Boolean(project.folders[0]!.branch));
  return <span role="group" aria-label="Project" className="inline-flex h-6 min-w-0 items-center rounded-control border border-solid border-line">
    <ProjectPicker project={project} alone={!second} onChoose={onChoose} />{second && <FoldersHalf key={project.id} folders={project.folders} projectName={project.name} {...rest} />}
  </span>;
}

function Composer({ folders: given, today = false, worktree = false, narrow }: { folders: Folder[]; today?: boolean; worktree?: boolean; narrow: boolean }) {
  const [projectId, setProjectId] = useState<string | undefined>('storefront');
  const picked = projects.find(({ id }) => id === projectId);
  const project = picked && (picked.id === 'storefront' ? { ...picked, folders: given } : picked);
  const folders = project?.folders ?? [];
  const copies = worktree && folders.some(({ branch }) => branch);
  const loose = folders.filter(({ branch }) => !branch);
  return <div className="grid min-w-0 gap-2">
    <div className="ui-squircle min-w-0 overflow-hidden rounded-surface border border-solid border-line bg-sidebar">
      {today && <TodayRow folders={folders} />}
      {copies && loose.length > 0 && <Notice form="line" tone="caution" role="status" className="rule-b px-3 py-2">{loose.length === 1 ? `${loose[0]!.name} has no Git, so it is edited in place.` : `${loose.length} folders have no Git, so they are edited in place.`}</Notice>}
      <div className="flex items-end gap-2 p-2">
        <IconButton label="Add"><PlusIcon size={16} /></IconButton>
        <p className="m-0 flex min-h-8 min-w-0 flex-1 items-center text-ui text-subtle">Describe a task</p>
        <Button variant="action" aria-label="Send message"><ArrowUpIcon size={16} /></Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
      <div role="group" aria-label="Where it runs" className="flex min-w-0 flex-wrap items-center gap-1">
        {today ? <span className="ui-chip" title="Project: storefront"><FolderIcon size={16} />{!narrow && 'storefront'}</span>
          : <ProjectChip project={project} worktree={worktree} narrow={narrow} onChoose={setProjectId} />}
        <span className="ui-chip">{copies ? <WorktreeIcon /> : <LaptopIcon size={16} />}{!narrow && (copies ? 'New worktree' : 'Local')}</span>
      </div>
      <div role="group" aria-label="How it works" className="ms-auto flex items-center gap-1">
        <span className="ui-chip"><HandIcon size={16} />{!narrow && 'Ask'}</span><span className="ui-chip text-ink">Opus · High</span>
      </div>
    </div>
  </div>;
}

function ComposerScene({ folders, narrow }: { folders: Folder[]; narrow: boolean }) {
  return <div className="mx-auto grid w-full max-w-3xl min-w-0 gap-8 p-4">
    {([['Today', { today: true }], ['Proposed', {}], ['Proposed, in a new worktree', { worktree: true }]] as const).map(([label, props]) => <section key={label} className="grid min-w-0 gap-2">
      <h2 className="ui-group-label">{label}</h2><Composer folders={folders} narrow={narrow} {...props} /></section>)}
    <section className="grid min-w-0 gap-2"><h2 className="ui-group-label">Proposed, agent working in its worktree</h2><StartedComposer folders={folders} narrow={narrow} /></section>
  </div>;
}

/** The copies of a thread's own: each repository on a new branch, from its last commit. */
const copied = (folders: Folder[]) => folders.map((folder) => folder.branch ? { ...folder, branch: `yokai/${worktreeName}`, ahead: 0, files: folder.files.slice(-1) } : folder);

function StartedComposer({ folders, narrow }: { folders: Folder[]; narrow: boolean }) {
  return <div className="grid min-w-0 gap-2">
    <div className="ui-squircle flex min-w-0 items-end gap-2 rounded-surface border border-solid border-line bg-sidebar p-2">
      <IconButton label="Add"><PlusIcon size={16} /></IconButton>
      <p className="m-0 flex min-h-8 min-w-0 flex-1 items-center text-ui text-subtle">Guide the current response</p>
      <Button variant="danger" aria-label="Stop response" className="size-main! shrink-0 p-0!"><StopIcon size={16} /></Button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
      <div role="group" aria-label="Where it runs" className="flex min-w-0 flex-wrap items-center gap-1">
        <FoldersHalf folders={copied(folders)} worktree thread narrow={narrow} />
        <span className="ui-chip" title={`Worktree ${worktreeName}. A thread stays where it started`}><WorktreeIcon /><span className="sr-only">Worktree </span><span className="max-w-40 truncate">{worktreeName}</span></span>
      </div>
      <div role="group" aria-label="How it works" className="ms-auto flex items-center gap-1">
        <span className="ui-chip"><HandIcon size={16} />{!narrow && 'Ask'}</span><span className="ui-chip text-ink">Opus · High</span>
      </div>
    </div>
  </div>;
}

/* Changes */

function Counts({ files }: { files: File[] }) {
  const lines = files.flatMap((file) => file.lines.split('\n'));
  const [added, removed] = ['+', '-'].map((sign) => lines.filter((line) => line.startsWith(sign)).length);
  return <span className="flex shrink-0 gap-1 text-caption tabular-nums">{added! > 0 && <span className="text-positive">+{added}</span>}{removed! > 0 && <span className="text-danger">−{removed}</span>}</span>;
}

function Diff({ file }: { file: File }) {
  let next = file.start;
  return <table className="diff my-1"><tbody>{file.lines.split('\n').map((line) => {
    const number = line.startsWith('-') ? next : next++;
    return <tr key={line} data-sign={line[0]}><td className="n">{number}</td><td className="s">{line[0] === '-' ? '−' : line[0]}</td><td className="c">{line.slice(1)}</td></tr>;
  })}</tbody></table>;
}

function Changes({ start, worktree }: { start: Folder[]; /** The name of the thread's own copy. */ worktree?: string }) {
  const [clashing, setClashing] = useState<string>();
  const [folders, setFolders] = useState(start);
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(['storefront/api/src/routes/checkout.ts']));
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [writing, setWriting] = useState<string>();
  const [treeChoice, setTree] = useState<boolean>();
  const [roomy, setRoomy] = useState(false);
  const root = useRef<HTMLElement>(null);
  const tree = treeChoice ?? roomy;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoomy(entry!.contentRect.width >= 720));
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);

  const flip = (set: ReadonlySet<string>, keys: string[], on: boolean) => { const next = new Set(set); for (const key of keys) if (on) next.add(key); else next.delete(key); return next; };
  const update = (id: string, patch: (folder: Folder) => Partial<Folder>) => setFolders((now) => now.map((folder) => folder.id === id ? { ...folder, ...patch(folder) } : folder));
  const all = folders.flatMap((folder) => folder.files.map((file) => ({ key: `${folder.id}/${file.path}`, file })));
  const busy = folders.filter(({ files }) => files.length);
  const allOpen = all.length > 0 && all.every(({ key }) => open.has(key));
  // Folders with something to do come first. The order holds while the list is open, so nothing moves after a commit.
  const rank = (folder: Folder) => folder.files.length ? 0 : folder.ahead ? 1 : folder.branch ? 2 : 3;
  const [order] = useState(() => [...start].sort((one, two) => rank(one) - rank(two)).map(({ id }) => id));
  const ordered = order.map((id) => folders.find((folder) => folder.id === id)!);

  const section = (folder: Folder) => {
    const title = titleOf(folder, folders);
    const keys = folder.files.map(({ path }) => `${folder.id}/${path}`);
    const picked = keys.filter((key) => !left.has(key));
    const shown = keys.length > 0 && !shut.has(folder.id);
    return <section key={folder.id} aria-label={title}>
      <div className="folder-head">
        <span className="flex min-w-0 flex-1 items-center gap-1">
          <span className="grid size-control shrink-0 place-items-center">{keys.length > 0 && <Checkbox aria-label={`Include all of ${title} in its commit`}
            checked={picked.length === keys.length ? true : picked.length ? 'indeterminate' : false} onCheckedChange={() => setLeft(flip(left, keys, picked.length === keys.length))}><CheckboxIndicator /></Checkbox>}</span>
          <BaseButton aria-expanded={keys.length ? shown : undefined} disabled={!keys.length} onClick={() => setShut(flip(shut, [folder.id], shown))}
            className="flex h-control opacity-100! min-w-0 items-center justify-start gap-2 rounded-control border-0 bg-transparent px-2 text-ui font-semibold text-ink">
            <span className={`text-subtle ${keys.length ? '' : 'invisible'}`}><Chevron open={shown} /></span><FolderMark first={folder.id === folders[0]!.id} /><FolderName folder={folder} folders={folders} />{folder.id === folders[0]!.id && <span className="sr-only">Primary</span>}
          </BaseButton>
          <Counts files={folder.files} />
        </span>
        <span className="flex shrink-0 items-center gap-1 [&_button]:shrink-0 @max-lg:w-full @max-lg:ps-8">
          {folder.branch ? <>
            {/* Every copy is on the worktree's branch, which the heading names once. */}
            {!worktree && <ActionMenu label={`Branch of ${title}`} hint="Branch" align="end" onAction={(value) => update(folder.id, () => ({ branch: value }))}
              trigger={<span className="flex min-w-0 items-center gap-2 px-1 text-xs font-normal text-muted"><BranchIcon size={16} className="shrink-0" /><span className="truncate font-mono">{folder.branch}</span><Chevron /></span>}
              items={branches.map((value) => ({ value, label: value, icon: <BranchIcon size={16} />, checked: value === folder.branch }))} />}
            <span className="flex-1" />
            {folder.files.length ? <Button variant="secondary" disabled={!picked.length} aria-expanded={writing === folder.id}
              onClick={() => setWriting(writing === folder.id ? undefined : folder.id)}><CheckIcon size={16} />Commit {count(picked.length, 'file')}<span className="sr-only"> in {title}</span></Button>
              : folder.merged ? <StatusLabel indicator="on">Merged into {folder.base}</StatusLabel>
              : folder.base && folder.ahead ? <Button variant="secondary" disabled={Boolean(folder.blocked) || clashing === folder.id}
                onClick={() => { if (folder.clash) setClashing(folder.id); else update(folder.id, () => ({ merged: true, ahead: 0 })); }}>
                <MergeIcon />Merge into {folder.base}<span className="sr-only"> in {title}</span></Button>
              : folder.ahead ? <Button variant="secondary" onClick={() => update(folder.id, () => ({ ahead: 0 }))}><ArrowUpIcon size={16} />Push {count(folder.ahead, 'commit')}<span className="sr-only"> in {title}</span></Button>
              : <span className="px-2 text-xs text-subtle">Up to date</span>}
            <ActionMenu label={`Git actions for ${title}`} hint="Git actions" trigger={<EllipsisIcon size={16} />} onAction={() => {}} items={[
              ...(folder.base ? [{ value: 'pull-request', label: 'Open pull request', icon: <GlobeIcon size={16} />, disabled: folder.merged || !folder.ahead }] : []),
              { value: 'fetch', label: 'Fetch', icon: <ArrowDownIcon size={16} /> },
              { value: 'commit-push', label: 'Commit and push', icon: <ArrowUpIcon size={16} />, disabled: !picked.length },
              { value: 'branch', label: 'Commit to a new branch', icon: <ForkIcon size={16} />, disabled: !picked.length },
              { value: 'stash', label: 'Stash changes', icon: <LayersIcon size={16} />, disabled: !keys.length }]} />
          </> : <><span className="flex-1" /><Button variant="secondary" aria-label={`Initialize Git in ${title}`} onClick={() => update(folder.id, () => ({ branch: 'main' }))}>Initialize Git</Button><span className="size-control shrink-0" /></>}
        </span>
      </div>
      {folder.blocked && <Notice form="line" tone="caution" role="status" className="rule-b px-3 py-2">{folder.blocked}</Notice>}
      {clashing === folder.id && <Notice form="strip" tone="caution" title={`${folder.clash} conflicts with ${folder.base}.`} actions={<span className="flex gap-2 @max-lg:w-full @max-lg:justify-end">
        <Button variant="secondary" onClick={() => { setClashing(undefined); update(folder.id, () => ({ clash: undefined })); }}>Mark resolved</Button>
        <Button onClick={() => setClashing(undefined)}>Abort merge</Button></span>}>Fix it here in the worktree. Your original folder is unchanged.</Notice>}
      {writing === folder.id && <form aria-label={`Commit ${title}`} className="rule-b grid gap-2 bg-sidebar p-2" onSubmit={(event) => {
        event.preventDefault(); setWriting(undefined);
        update(folder.id, ({ ahead, files }) => ({ ahead: ahead + 1, files: files.filter(({ path }) => left.has(`${folder.id}/${path}`)) }));
      }}>
        <Textarea autoFocus rows={2} aria-label={`Commit message for ${title}`} placeholder="Message, or leave empty for the agent to write" className="h-14! min-h-0! text-xs" />
        <div className="flex justify-end gap-2"><Button type="button" onClick={() => setWriting(undefined)}>Cancel</Button><Button type="submit" variant="primary">Commit</Button></div>
      </form>}
      {shown && folder.files.map((file) => {
        const key = `${folder.id}/${file.path}`;
        const reading = open.has(key);
        return <section key={key} aria-label={base(file.path)}>
          <div className="file-head">
            <span className="grid size-control shrink-0 place-items-center"><Checkbox aria-label={`Include ${base(file.path)}`} checked={!left.has(key)} onCheckedChange={() => setLeft(flip(left, [key], !left.has(key)))}><CheckboxIndicator /></Checkbox></span>
            <BaseButton aria-expanded={reading} onClick={() => setOpen(flip(open, [key], !reading))}
              className="flex min-h-9 min-w-0 flex-1 items-center justify-start gap-2 rounded-control border-0 bg-transparent px-2 text-start text-xs font-normal text-ink">
              <span className="text-subtle"><Chevron open={reading} /></span><FileTypeIcon path={file.path} /><span className="min-w-0 truncate">{base(file.path)}</span>
              <span className="min-w-0 shrink-[99] truncate text-subtle @max-lg:hidden">{directory(file.path)}</span>
              <span className="ms-auto flex shrink-0 items-center gap-2">{file.status === 'A' && <span className="text-caption text-subtle">New</span>}<Counts files={[file]} /></span>
            </BaseButton>
          </div>
          {reading && <Diff file={file} />}
        </section>;
      })}
    </section>;
  };

  return <section ref={root} aria-label="Changes" className="flex min-h-0 flex-1 flex-col">
    <header className="rule-b @container flex shrink-0 items-center gap-2 p-1">
      <IconButton label={allOpen ? 'Collapse all' : 'Expand all'} disabled={!all.length} onClick={() => setOpen(allOpen ? new Set() : new Set(all.map(({ key }) => key)))}>{allOpen ? <FoldAllIcon size={16} /> : <UnfoldAllIcon size={16} />}</IconButton>
      <ActionMenu label="Changes shown" align="start" onAction={() => {}} trigger={<span className="flex items-center gap-2 px-1 text-ui font-semibold text-ink">Uncommitted<Chevron /></span>}
        items={[{ value: 'a', label: 'Uncommitted', icon: <DiffIcon size={16} />, checked: true, detail: `${count(all.length, 'file')} in ${count(busy.length, 'folder')}` }, { value: 'b', label: 'Last turn', icon: <MessageIcon size={16} />, checked: false }]} />
      <span className="flex h-4 min-w-0 flex-1 flex-wrap gap-x-3 overflow-hidden text-xs leading-4 whitespace-nowrap text-subtle">
        {worktree && <span className="flex items-center gap-1 text-muted"><WorktreeIcon /><span className="sr-only">Worktree </span>{worktree}</span>}<Counts files={all.map(({ file }) => file)} />
        <span>{all.length ? `${count(all.length, 'file')} in ${count(busy.length, 'folder')}` : 'Everything is committed'}</span></span>
      <IconButton label={tree ? 'Hide file tree' : 'Show file tree'} aria-pressed={tree} onClick={() => setTree(!tree)}><FilesPanelIcon size={16} /></IconButton>
    </header>
    <div className="relative flex min-h-0 flex-1">
      <div className="@container min-h-0 min-w-0 flex-1 overflow-auto pb-3"><div className="changes">{ordered.map(section)}</div></div>
      {tree && <aside aria-label="File tree" className={`flex w-64 flex-col overflow-auto border-0 border-s border-solid border-line bg-canvas p-2 ${roomy ? 'shrink-0' : 'absolute inset-y-0 end-0 z-30 shadow-overlay'}`}>
        <Tree aria-label="Changed files" activation="manual" expandOnPress defaultExpanded={busy.map(({ id }) => id)}>
          {busy.map((folder) => <TreeItem key={folder.id} value={folder.id} label={titleOf(folder, folders)} branch className="rounded-control">
            <TreeItemLabel className="flex min-h-control items-center gap-2 rounded-control px-2 text-xs font-semibold hover:bg-raised"><TreeItemIndicator className="text-muted"><Chevron /></TreeItemIndicator><FolderIcon size={16} className="shrink-0 text-muted" /><FolderName folder={folder} folders={folders} /></TreeItemLabel>
            <TreeGroup className="ps-3">{folder.files.map((file) => <TreeItem key={file.path} value={`${folder.id}/${file.path}`} label={base(file.path)} branch={false} className="rounded-control">
              <TreeItemLabel className="flex min-h-control min-w-0 items-center gap-2 rounded-control px-2 text-xs hover:bg-raised"><FileTypeIcon path={file.path} className="ms-4" /><span className="min-w-0 flex-1 truncate">{base(file.path)}</span><Counts files={[file]} /></TreeItemLabel>
            </TreeItem>)}</TreeGroup>
          </TreeItem>)}
        </Tree>
      </aside>}
    </div>
  </section>;
}

/* Project page, New project and the sidebar card */

/** The folders of a project, editable in place. */
function FolderList({ folders, onChange, git = false }: { folders: Folder[]; onChange(folders: Folder[]): void; git?: boolean }) {
  if (!folders.length) return <p className="ui-list m-0 px-3 py-3 text-ui text-muted">No folders yet</p>;
  return <ul aria-label="Folders" className="ui-list @container m-0 list-none p-0">
    {folders.map((folder, index) => <li key={folder.id} className="flex min-h-11 min-w-0 items-center gap-3 py-1 ps-3 pe-2">
      <FolderMark first={index === 0} />
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4">
        <span className="grid min-w-0 flex-1 basis-40"><span className="flex min-w-0 items-center gap-2"><span className="truncate text-ui font-medium">{folder.name}</span>{index === 0 && <Primary />}</span>
          <span className="truncate text-xs text-subtle">in {folder.parent}</span></span>
        {git && <GitFacts folder={folder} />}
      </span>
      <ActionMenu label={`Actions for ${titleOf(folder, folders)}`} hint="Folder actions" trigger={<EllipsisIcon size={16} />}
        onAction={(value) => { const rest = folders.filter((other) => other !== folder); if (value === 'primary') onChange([folder, ...rest]); if (value === 'remove') onChange(rest); }}
        items={[{ value: 'primary', label: 'Make primary', icon: <FolderOpenIcon size={16} />, disabled: index === 0 },
          ...(git ? [{ value: 'changes', label: 'Open in Changes', icon: <DiffIcon size={16} />, disabled: !folder.files.length }] : []),
          { value: 'remove', label: 'Remove from project', icon: <XIcon size={16} />, separated: true, disabled: git && folders.length === 1, detail: 'The folder is not touched' }]} />
    </li>)}
  </ul>;
}

const payments: Folder = { id: 'platform/payments-sdk', name: 'payments-sdk', parent: 'platform', branch: 'main', ahead: 0, files: [] };
const added = (folders: Folder[]) => folders.some(({ id }) => id === payments.id) ? folders : [...folders, payments];

function ProjectPage({ start }: { start: Folder[] }) {
  const [folders, setFolders] = useState(start);
  const threads = ['Add discount codes to checkout', 'Fix tax rounding', 'Move emails to the new template'];
  return <div className="min-h-0 flex-1 overflow-auto"><div className="mx-auto flex w-full max-w-[51.5rem] flex-col gap-6 px-8 py-6">
    <PageHeading title="storefront" metadata={<><span>{count(threads.length, 'thread')}</span><span aria-hidden="true">·</span><span>{count(folders.length, 'folder')}</span></>}
      actions={<><Button>Remove project</Button><Button variant="primary">Start a thread</Button></>} />
    <PageGroup label="Folders" id="folders" action={<IconButton label="Add folders" onClick={() => setFolders(added)}><FolderAddIcon size={16} /></IconButton>}>
      <FolderList folders={folders} onChange={setFolders} git />
      {folders !== start && <Notice form="line" tone="info" role="status">New threads use these folders. Started threads keep the ones they began with.</Notice>}
    </PageGroup>
    <PageGroup label="Threads" id="threads"><ul className="ui-list m-0 list-none p-0">{threads.map((title) => <li key={title} className="ui-row gap-3"><MessageIcon size={16} className="shrink-0 text-subtle" /><span className="min-w-0 flex-1 truncate text-ui">{title}</span><ChevronRightIcon size={12} className="text-subtle" /></li>)}</ul></PageGroup>
  </div></div>;
}

function NewProject() {
  const [folders, setFolders] = useState(fewFolders.slice(0, 2));
  const [name, setName] = useState<string>();
  const shown = name ?? folders[0]?.name ?? '';
  return <div className="grid flex-1 place-items-center p-4"><section role="group" aria-label="New project" className="ui-dialog-surface grid w-full max-w-[29rem] gap-4 p-4">
    <h2 className="ui-section-title m-0">New project</h2>
    <PageGroup label="Folders" id="new-folders" action={<Button variant="secondary" onClick={() => setFolders(folders.length < 2 ? fewFolders.slice(0, 2) : added(folders))}><FolderAddIcon size={16} />Add folders</Button>}>
      <FolderList folders={folders} onChange={setFolders} />
    </PageGroup>
    <TextField label="Name" value={shown} onValueChange={setName} />
    <div className="flex justify-end gap-2"><Button variant="secondary">Cancel</Button><Button variant="primary" disabled={!folders.length || !shown.trim()}>Create project</Button></div>
  </section></div>;
}

function SidebarCard({ folders }: { folders: Folder[] }) {
  return <div className="flex flex-wrap items-start gap-2 p-4">
    <div className="flex min-h-[1.875rem] w-56 items-center gap-2 rounded-control bg-raised px-2"><FolderOpenIcon size={16} className="text-muted" /><span className="flex-1">storefront</span><span className="text-xs text-subtle">3</span></div>
    <section aria-label="storefront details" className="ui-overlay-surface ui-edge w-64 max-w-full overflow-hidden rounded-field shadow-overlay">
      <p className="m-0 flex items-baseline justify-between gap-2 px-3 py-2"><span className="text-ui font-semibold">storefront</span><span className="text-xs text-subtle">{count(folders.length, 'folder')}</span></p>
      <ul className="rule-t m-0 grid max-h-56 list-none overflow-y-auto px-3 py-1">{folders.map((folder, index) => <li key={folder.id} className="flex min-h-control min-w-0 items-center gap-2 text-xs">
        <FolderMark first={index === 0} /><span className="flex min-w-0 items-center gap-2"><FolderName folder={folder} folders={folders} />{index === 0 && <Primary />}</span><span className="flex-1" />
        {folder.files.length > 0 && <span className="shrink-0 tabular-nums text-muted">{folder.files.length} changed</span>}</li>)}</ul>
      <div className="rule-t p-1"><Button className="w-full justify-start! px-2! text-xs!">Open project</Button></div>
    </section>
  </div>;
}

function App() {
  const [scene, setScene] = useState<Scene>(() => (location.hash.slice(1) in scenes ? location.hash.slice(1) : 'composer') as Scene);
  const [many, setMany] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState<number>();
  const [actual, setActual] = useState(0);
  const pane = useRef<HTMLDivElement>(null);
  const folders = many ? manyFolders : fewFolders;
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setActual(Math.round(entry!.borderBoxSize[0]!.inlineSize)));
    observer.observe(pane.current!);
    return () => observer.disconnect();
  }, [scene, many]);
  const resize = (next: number) => setWidth(Math.max(320, next));
  const views: Record<Scene, ReactNode> = {
    composer: <div className="min-h-0 flex-1 overflow-auto pt-24"><ComposerScene folders={folders} narrow={actual < 512} /></div>,
    changes: <Changes start={folders} />, worktree: <Changes start={worktreeFolders} worktree={worktreeName} />, project: <ProjectPage start={folders} />, create: <NewProject />, sidebar: <SidebarCard folders={folders} />,
  };
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-4 p-4">
    <header className="flex flex-wrap items-center gap-2"><h1 className="me-2 text-title font-semibold">Project folders</h1>
      <div className="max-w-full overflow-x-auto"><Segments label="Screen" value={scene} options={(Object.keys(scenes) as Scene[]).map((value) => ({ value, label: scenes[value] }))} onChange={(value) => setScene(value)} /></div>
      <span className="flex-1" /><span className="text-xs tabular-nums text-subtle">{actual} px</span>
      <Segments label="Folders" value={many ? 'many' : 'few'} options={[{ value: 'few', label: '4 folders' }, { value: 'many', label: '12 folders' }]} onChange={(value) => setMany(value === 'many')} />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(value) => setTheme(value)} />
    </header>
    <div className="flex min-h-0 min-w-0">
      <div ref={pane} className="frame min-w-0" style={{ width: width ?? '100%' }} key={`${scene}:${many}`}>{views[scene]}</div>
      <div role="separator" aria-label="Resize" aria-orientation="vertical" aria-valuenow={actual} tabIndex={0} className="grid w-3 shrink-0 cursor-col-resize touch-none place-items-center"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX - pane.current!.getBoundingClientRect().left); }}
        onKeyDown={(event) => { if (event.key === 'ArrowRight') resize(actual + 32); if (event.key === 'ArrowLeft') resize(actual - 32); }}><span aria-hidden="true" className="h-8 w-1 rounded-sm bg-edge" /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
