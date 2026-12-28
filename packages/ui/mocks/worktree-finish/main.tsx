// Finishing a thread's worktree: merging it into the branch it started from, resolving conflicts in it, and removing it.
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowUpIcon, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, CircleCheckIcon, ClockIcon, DiffIcon, EllipsisIcon, EmptyState, FileTypeIcon,
  FilesPanelIcon, FlatTabs, MergeIcon, FolderIcon, FolderOpenIcon, GlobeIcon, IconButton, LayersIcon, Loading, MessageIcon, Modal, Notice, PencilIcon, PlusIcon, PushIcon,
  RetryIcon, Segments, StatusLabel, SwitchRow, Textarea, TrashIcon, WorktreeIcon, WrapIcon,
} from '../../src';
import type { ActionMenuItem } from '../../src';
import './style.css';

const scenes = { commit: 'To commit', ready: 'Ready', conflict: 'Conflicts', blocked: 'Blocked', merged: 'Merged', removed: 'Removed', several: 'Several folders' } as const;
type Scene = keyof typeof scenes;
type Source = 'uncommitted' | 'turn' | 'branch' | 'commits';
type Asking = 'remove' | 'delete';

const branch = 'yokai/discount-codes';
const sources = {
  uncommitted: { label: 'Uncommitted', icon: <DiffIcon size={16} /> },
  turn: { label: 'Last turn', icon: <MessageIcon size={16} /> },
  branch: { label: 'Compared with main', icon: <MergeIcon /> },
  commits: { label: 'Commits', icon: <ClockIcon size={16} /> },
};
type File = { path: string; status: 'M' | 'A' | 'U'; added: number; removed: number };
const work: File[] = [
  { path: 'src/checkout/total.ts', status: 'M', added: 24, removed: 6 },
  { path: 'src/checkout/discount.ts', status: 'A', added: 61, removed: 0 },
  { path: 'src/checkout/discount.test.ts', status: 'A', added: 48, removed: 0 },
  { path: 'src/checkout/summary.tsx', status: 'M', added: 12, removed: 3 },
];
const loose = [work[0]!, work[3]!];
const conflicted: File[] = [{ ...work[0]!, status: 'U' }];
const siteWork: File[] = [{ path: 'pages/pricing.md', status: 'M', added: 9, removed: 2 }];
const marks = { M: ['Modified', 'text-positive'], A: ['Added', 'text-positive'], U: ['Conflict', 'text-caution'] } as const;
const counted = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function Totals({ files }: { files: readonly File[] }) {
  const sum = (key: 'added' | 'removed') => files.reduce((total, file) => total + file[key], 0);
  return <span className="flex shrink-0 gap-1 text-caption tabular-nums"><span className="text-positive">+{sum('added')}</span>
    {sum('removed') > 0 && <span className="text-danger">−{sum('removed')}</span>}</span>;
}

function Files({ files, picking }: { files: readonly File[]; picking?: boolean }) {
  return <>{files.map((file) => {
    const at = file.path.lastIndexOf('/');
    const [word, tone] = marks[file.status];
    return <div key={file.path} className="file-row">
      {picking && <Checkbox aria-label={`Include ${file.path.slice(at + 1)} in the commit`} defaultChecked><CheckboxIndicator /></Checkbox>}
      <span className="text-subtle"><Chevron open={false} /></span><FileTypeIcon path={file.path} />
      <span className="min-w-0 truncate" title={file.path}>{file.path.slice(at + 1)}</span>
      <span className="min-w-0 shrink-[99] truncate text-subtle @max-md:hidden">{file.path.slice(0, at)}</span>
      <span className="ms-auto flex shrink-0 items-center gap-2"><Totals files={[file]} /><span title={word} className={`w-3 text-center text-caption font-semibold ${tone}`}>{file.status}</span></span>
    </div>;
  })}</>;
}

/** Opens under the heading, where the commit message does. */
function MergeBox({ commits, moved, last = true, onCancel, onMerge }: {
  commits: number;
  /** Commits main has that the worktree does not. */
  moved: number;
  /** No other folder's copy still waits to be merged. */
  last?: boolean;
  onCancel(): void;
  onMerge(remove: boolean): void;
}) {
  const [how, setHow] = useState<'all' | 'one'>('all');
  const [remove, setRemove] = useState(true);
  const [message, setMessage] = useState('');
  const label = useId();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus(); }, []);
  return <form ref={form} aria-labelledby={label} className="rule-b grid gap-2 bg-sidebar p-3" onSubmit={(event) => { event.preventDefault(); onMerge(remove); }}
    onKeyDown={(event) => { if (event.key === 'Escape') onCancel(); }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span id={label} className="font-semibold">Merge {counted(commits, 'commit')} into main</span>
      {commits > 1 && <Segments label="Commits on main" value={how} onChange={setHow} options={[{ value: 'all', label: 'Keep commits' }, { value: 'one', label: 'Squash' }]} />}
    </div>
    {how === 'one' && <div className="relative"><Textarea aria-label="Commit message" rows={2} value={message} onChange={(event) => setMessage(event.currentTarget.value)} className="h-14! min-h-0! pe-9! text-xs"
      placeholder="Message, or leave empty for the agent to write" />
      <IconButton label="Write the message now" className="absolute! end-1 top-1" onClick={() => setMessage('Add discount codes to the checkout')}><PencilIcon size={16} /></IconButton></div>}
    {moved > 0 && <p className="text-xs text-muted">main has {counted(moved, 'new commit')}. They are merged into this worktree first, so any conflict is resolved here.</p>}
    <div className="-mx-3"><SwitchRow label={last ? 'Remove worktree after merging' : 'Remove worktree once every folder is merged'} description="The thread stays. Files Git ignores here, such as .env, are deleted." checked={remove} onChange={setRemove} /></div>
    <div className="flex justify-end gap-2"><Button type="button" onClick={onCancel}>Cancel</Button><Button type="submit" variant="primary">Merge</Button></div>
  </form>;
}

/** The same facts whether the worktree goes by itself or with its thread. */
function RemoveDialog({ asking, scene, onClose, onRemove }: { asking?: Asking; scene: Scene; onClose(): void; onRemove(): void }) {
  // Kept while the dialog closes, so its words do not change on the way out.
  const [shown, setShown] = useState<Asking>('remove');
  if (asking && asking !== shown) setShown(asking);
  const thread = shown === 'delete';
  const uncommitted = scene === 'commit' || scene === 'conflict';
  const merged = scene === 'merged';
  const gone = scene === 'removed';
  return <Modal title={thread ? 'Delete thread?' : 'Remove worktree?'} open={Boolean(asking)} initialFocus="#remove-cancel" onOpenChange={(next) => { if (!next) onClose(); }}>
    <div className="mt-3 grid gap-3">
      <p className="text-muted">{thread ? '“Add discount codes” and its messages are permanently deleted.' : 'The thread and its messages stay. You can restore the worktree from it later.'}</p>
      {uncommitted ? <Notice tone="caution" title="2 files are not committed">{thread ? `The worktree and ${branch} stay on disk.` : 'Commit or discard them first.'}</Notice>
        : !gone && <ul className="ui-list m-0 grid list-none p-0 text-xs">
          <li className="flex items-start gap-2 px-3 py-2">{merged ? <CircleCheckIcon className="shrink-0 text-positive" /> : <BranchIcon className="shrink-0 text-subtle" />}
            <span className="min-w-0 wrap-anywhere">{merged ? `Every commit is in main, so ${branch} is deleted too.` : `3 commits are not in main. ${branch} stays in the repository with them.`}</span></li>
          <li className="flex items-start gap-2 px-3 py-2"><TrashIcon className="shrink-0 text-danger" />
            <span className="min-w-0 wrap-anywhere">Files Git ignores are deleted: <span className="font-mono">.env</span>, <span className="font-mono">node_modules</span></span></li>
        </ul>}
      <div className="flex justify-end gap-2"><Button id="remove-cancel" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={uncommitted && !thread} onClick={onRemove}>{thread ? 'Delete' : 'Remove'}</Button></div>
    </div>
  </Modal>;
}

/** One copied folder of several. Each merges by itself, as each commits by itself. */
function Folder({ name, files, commits, primary, last, onMerged }: { name: string; files: readonly File[]; commits: number; primary?: boolean; last: boolean; onMerged(remove: boolean): void }) {
  const [merging, setMerging] = useState(false);
  const [merged, setMerged] = useState(false);
  return <section aria-label={name}>
    <div className="folder-head">
      <span className="flex min-w-0 flex-1 items-center gap-2"><Chevron open={!merged} />{primary ? <FolderOpenIcon className="shrink-0 text-muted" /> : <FolderIcon className="shrink-0 text-muted" />}
        <span className="font-semibold">{name}</span>{!merged && <Totals files={files} />}</span>
      {merged ? <StatusLabel indicator="on">Merged into main</StatusLabel> : <>
        <span className="text-xs text-subtle">{commits} ahead of main</span>
        <Button variant="secondary" aria-expanded={merging} onClick={() => setMerging(!merging)}><MergeIcon />Merge into main<span className="sr-only"> in {name}</span></Button></>}
    </div>
    {merging && <MergeBox commits={commits} moved={0} last={last} onCancel={() => setMerging(false)} onMerge={(remove) => { setMerging(false); setMerged(true); onMerged(remove); }} />}
    {!merged && <Files files={files} />}
  </section>;
}

function Changes({ scene, kept, onScene, onAsk, agent }: { scene: Scene; /** Removed before it was merged. */ kept: boolean; onScene(scene: Scene): void; onAsk(asking: Asking): void; agent: boolean }) {
  const [source, setSource] = useState<Source>(scene === 'commit' || scene === 'conflict' ? 'uncommitted' : 'branch');
  const [merging, setMerging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mergedFolders, setMergedFolders] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const several = scene === 'several';
  const conflict = scene === 'conflict';
  const ahead = scene === 'ready' || scene === 'blocked' || scene === 'commit';
  const files = source === 'uncommitted' ? scene === 'commit' ? loose : conflict ? conflicted : [] : source === 'commits' || scene === 'merged' ? [] : work;

  function merge(remove: boolean) {
    setMerging(false);
    setBusy(true);
    timer.current = setTimeout(() => onScene(remove ? 'removed' : 'merged'), 1200);
  }

  if (scene === 'removed') return <section aria-label="Changes" className="flex min-h-0 flex-1">
    <EmptyState icon={<WorktreeIcon />} title="Worktree removed" description={kept ? `Its 3 commits are on ${branch}.` : 'Its commits are in main.'} action={<Button variant="secondary" onClick={() => onScene(kept ? 'ready' : 'merged')}><RetryIcon />Restore worktree</Button>} />
  </section>;

  const step = scene === 'commit' ? { label: 'Commit 2 files', icon: <CheckIcon />, run: () => onScene('ready') }
    : ahead ? { label: 'Merge into main', icon: <MergeIcon />, run: () => setMerging(!merging) }
    : scene === 'merged' ? { label: 'Remove worktree', icon: <TrashIcon />, run: () => onAsk('remove') } : undefined;
  const state = busy ? undefined : conflict ? <StatusLabel indicator="attention">Merging main</StatusLabel>
    : scene === 'merged' ? <StatusLabel indicator="on">Merged into main</StatusLabel>
    : <span>{scene === 'commit' ? 2 : 3} ahead of main</span>;
  const menu: ActionMenuItem[] = [
    { value: 'read', label: 'Mark all read', icon: <CircleCheckIcon size={16} /> },
    { value: 'refresh', label: 'Refresh changes', icon: <RetryIcon size={16} /> },
    { value: 'remove', label: 'Remove worktree', icon: <TrashIcon size={16} />, danger: true, separated: true, disabled: agent || busy, ...(agent && { detail: 'Stop the agent first' }) },
  ];
  return <section aria-label="Changes" className="@container flex min-h-0 min-w-0 flex-1 flex-col">
    <header className="rule-b shrink-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 p-1">
        <ActionMenu label={`Changes shown: ${sources[source].label}`} hint="Changes shown" align="start" onAction={(value) => setSource(value as Source)}
          trigger={<span className="flex items-center gap-2 px-1 text-ui font-semibold text-ink">{sources[source].label}<Chevron /></span>}
          items={(Object.keys(sources) as Source[]).map((value) => ({ value, ...sources[value], checked: value === source }))} />
        <span className="flex h-4 min-w-0 flex-1 basis-0 flex-wrap gap-x-3 overflow-hidden text-xs leading-4 whitespace-nowrap text-subtle">{/* Nothing, first in the row, so totals that do not fit drop out whole. */}<span className="-me-3 h-4 w-0" />{files.length > 0 && !several && <><Totals files={files} /><span>{counted(files.length, 'file')}</span></>}</span>
        <span className="flex items-center gap-1">
          <IconButton label="Wrap long lines" side="bottom"><WrapIcon /></IconButton>
          <ActionMenu label="More options" trigger={<EllipsisIcon size={16} />} items={menu} onAction={(value) => { if (value === 'remove') onAsk('remove'); }} />
          <IconButton label="Show file tree" side="bottom" shortcut="T"><FilesPanelIcon /></IconButton>
        </span>
        {!several && <>
          <span className="h-0 basis-full" />
          <span className="flex min-w-48 flex-1 flex-wrap items-center gap-x-3 px-1 text-xs text-subtle">
            <span className="flex min-w-0 items-center gap-2 text-ink"><BranchIcon className="shrink-0 text-subtle" /><span className="min-w-0 truncate" title={branch}>{branch}</span></span>
            {state}{agent && <StatusLabel indicator="running">Agent working</StatusLabel>}
          </span>
          <span className="ms-auto flex items-center gap-1 @max-sm:w-full">
            {scene === 'commit' && <IconButton label="Stash changes" side="bottom" disabled={agent}><LayersIcon /></IconButton>}
            {ahead && <><IconButton label="Push" side="bottom"><PushIcon /></IconButton><IconButton label="Open pull request" side="bottom"><GlobeIcon /></IconButton></>}
            {step && <Button variant="primary" className="@max-sm:flex-1" aria-expanded={ahead && scene !== 'commit' ? merging : undefined} disabled={busy || agent && scene !== 'commit'} onClick={step.run}>{step.icon}{step.label}</Button>}
          </span>
        </>}
      </div>
      {busy && <Loading size="line" className="px-2 pb-2">Merging into main</Loading>}
      {conflict && <div className="p-2 pt-0"><Notice tone="caution" title="1 file has conflicts" actions={<>
        <Button variant="secondary" disabled={agent} onClick={() => onScene('ready')}>Mark resolved</Button><Button disabled={agent} onClick={() => onScene('ready')}>Abort merge</Button></>}>
        main changed the same lines. Fix the markers here or ask the agent to, then mark the file resolved. main is unchanged.</Notice></div>}
      {scene === 'blocked' && !merging && !busy && <div className="p-2 pt-0"><Notice tone="caution" title="main has uncommitted changes in the way" actions={<>
        <Button variant="secondary">Open project changes</Button><Button onClick={() => onScene('ready')}>Dismiss</Button></>}>
        <span className="font-mono text-xs">src/checkout/total.ts</span> is edited in the project folder. Commit or stash it there, then merge again.</Notice></div>}
    </header>
    {merging && <MergeBox commits={3} moved={2} onCancel={() => setMerging(false)} onMerge={merge} />}
    <div className="@container min-h-0 flex-1 overflow-auto">
      {several ? <>
        <Folder name="shop" primary files={work} commits={3} last={mergedFolders === 1} onMerged={(remove) => { setMergedFolders((now) => now + 1); if (mergedFolders === 1 && remove) onScene('removed'); }} />
        <Folder name="site" files={siteWork} commits={1} last={mergedFolders === 1} onMerged={(remove) => { setMergedFolders((now) => now + 1); if (mergedFolders === 1 && remove) onScene('removed'); }} />
        <div className="folder-head"><span className="flex min-w-0 flex-1 items-center gap-2"><span className="invisible"><Chevron open={false} /></span><FolderIcon className="shrink-0 text-muted" /><span className="font-semibold">design-notes</span></span><span className="text-xs text-subtle">Edited in place</span></div>
      </> : files.length ? <Files files={files} picking={scene === 'commit' && source === 'uncommitted'} />
        : <div className="flex min-h-full"><EmptyState icon={<DiffIcon />} title={scene === 'merged' ? 'Nothing left to merge' : 'Everything is committed'} /></div>}
    </div>
  </section>;
}

function Thread({ scene, kept, onScene, onAsk }: { scene: Scene; kept: boolean; onScene(scene: Scene): void; onAsk(asking: Asking): void }) {
  const removed = scene === 'removed';
  const say = (children: ReactNode) => <p className="text-chat">{children}</p>;
  return <section aria-label="Thread" className="flex min-w-0 flex-1 flex-col">
    <header className="rule-b flex min-h-11 shrink-0 items-center gap-2 px-3"><span className="min-w-0 truncate"><span className="text-muted">shop / </span><span className="font-semibold">Add discount codes</span></span><span className="flex-1" />
      <ActionMenu label="Thread actions" trigger={<EllipsisIcon size={16} />} onAction={(value) => onAsk(value as Asking)} items={[
        ...(removed ? [] : [{ value: 'remove', label: 'Remove worktree', icon: <WorktreeIcon size={16} /> }]),
        { value: 'delete', label: 'Delete thread', icon: <TrashIcon size={16} />, danger: true }]} /></header>
    <div className="mx-auto grid w-full max-w-3xl min-h-0 flex-1 content-start gap-6 overflow-auto p-6">
      <p className="ui-squircle ms-auto w-fit max-w-[85%] rounded-surface bg-raised px-4 py-2 text-chat">Add discount codes to the checkout</p>
      {say('Discount codes work in the checkout now. A code is checked when it is applied and again when the order is placed, and the total shows what it took off.')}
    </div>
    <div className="mx-auto grid w-full max-w-3xl shrink-0 gap-2 p-4">
      {removed && <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-muted"><WorktreeIcon className="shrink-0" /><span className="min-w-0 flex-1">Worktree removed. Restore it to go on from {kept ? 'its branch' : 'main'}.</span>
        <Button variant="secondary" onClick={() => onScene(kept ? 'ready' : 'merged')}>Restore</Button></div>}
      <div className="ui-squircle flex items-center gap-2 rounded-surface bg-sidebar p-2">
        <IconButton label="Add" disabled={removed}><PlusIcon /></IconButton><span className={`flex-1 text-subtle ${removed ? 'opacity-50' : ''}`}>Reply</span>
        <Button variant="action" aria-label="Send message" disabled><ArrowUpIcon /></Button></div>
      {!removed && <span className="ui-chip w-fit"><WorktreeIcon />discount-codes</span>}
    </div>
  </section>;
}

function App() {
  const [scene, setScene] = useState<Scene>(() => (Object.keys(scenes) as Scene[]).find((name) => name === location.hash.slice(1)) ?? 'ready');
  const [asking, setAsking] = useState<Asking>();
  const [kept, setKept] = useState(false);
  const [agent, setAgent] = useState(false);
  const [light, setLight] = useState(false);
  const [width, setWidth] = useState(560);
  const pane = useRef<HTMLDivElement>(null);
  const show = (next: Scene) => { setKept(false); setScene(next); };
  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-4 p-6">
    <header className="flex flex-wrap items-center gap-2">
      <h1 className="me-4 text-title font-semibold">Finish a worktree</h1>
      <div className="max-w-full overflow-x-auto"><FlatTabs label="State" value={scene} onChange={show} tabs={(Object.keys(scenes) as Scene[]).map((value) => ({ value, label: scenes[value] }))} /></div>
      <span className="flex-1" />
      {[320, 560, 760].map((value) => <Button key={value} variant="secondary" aria-pressed={width === value} className="aria-pressed:bg-selected" onClick={() => setWidth(value)}>{value}</Button>)}
      <Button variant="secondary" aria-pressed={agent} className="aria-pressed:bg-selected" onClick={() => setAgent(!agent)}>Agent working</Button>
      <Button variant="secondary" aria-pressed={light} className="aria-pressed:bg-selected" onClick={() => setLight(!light)}>Light theme</Button>
    </header>
    <div className="frame">
      <Thread scene={scene} kept={kept} onScene={show} onAsk={setAsking} />
      <div role="separator" aria-label="Resize pane" aria-orientation="vertical" aria-valuenow={width} tabIndex={0} className="w-1 shrink-0 cursor-col-resize touch-none border-s border-line hover:bg-raised"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) setWidth(Math.round(Math.min(900, Math.max(288, pane.current!.getBoundingClientRect().right - event.clientX)))); }}
        onKeyDown={(event) => { if (event.key === 'ArrowLeft') setWidth(Math.min(900, width + 32)); if (event.key === 'ArrowRight') setWidth(Math.max(288, width - 32)); }} />
      <div ref={pane} className="flex min-h-0 max-w-[75%] shrink-0" style={{ width }}><Changes key={scene} scene={scene} kept={kept} onScene={show} onAsk={setAsking} agent={agent} /></div>
    </div>
    <RemoveDialog asking={asking} scene={scene} onClose={() => setAsking(undefined)} onRemove={() => { if (asking === 'remove') { setKept(scene !== 'merged'); setScene('removed'); } setAsking(undefined); }} />
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
