// The Changes tab on a phone: large rows, one column, and the next step within reach of a thumb.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownIcon, ArrowUpIcon, BaseButton, BlocksIcon, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, CircleCheckIcon, CopyIcon, DiffIcon, EllipsisIcon, EyeIcon,
  FilesPanelIcon, FileTextIcon, FileTypeIcon, FolderIcon, ForkIcon, IconButton, LayersIcon, PanelRightCloseIcon, PencilIcon, PlusIcon, RetryIcon, SearchField, Segments, TerminalIcon, Textarea, TrashIcon,
} from '../../src';
import { changes, commits } from '../changes-redesign/data';
import type { Change } from '../changes-redesign/data';
import './style.css';

type Source = 'uncommitted' | 'turn' | 'commits';
type Sheet = 'tree' | 'commit' | 'actions' | 'file';
const base = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const folder = (path: string) => path.slice(0, path.lastIndexOf('/'));
const words = { M: '', A: 'New', D: 'Deleted', U: 'Conflict' };

function Counts({ list }: { list: Change[] }) {
  const added = list.reduce((total, file) => total + file.added, 0);
  const removed = list.reduce((total, file) => total + file.removed, 0);
  return <span className="flex shrink-0 gap-1 text-xs tabular-nums">
    {added > 0 && <span className="text-positive">+{added}</span>}{removed > 0 && <span className="text-danger">−{removed}</span>}
  </span>;
}

function Diff({ file }: { file: Change }) {
  return <div role="region" aria-label={`Changes to ${base(file.path)}`} className="py-1">
    {file.hunks.map(([start, body]) => {
      let [old, next] = [start, start];
      return <div key={start}>
        {start > 1 && <p className="m-0 flex min-h-9 items-center gap-2 px-3 text-xs text-subtle"><Chevron open={false} />Unchanged lines</p>}
        <table className="diff"><tbody>{body.split('\n').map((line, row) => {
          const sign = line[0] ?? ' ';
          const number = sign === '-' ? old++ : (sign === '+' ? next++ : (old++, next++));
          return <tr key={row} data-sign={sign}><td className="n">{number}</td><td className="s">{sign === '-' ? '−' : sign.trim()}</td><td className="c">{line.slice(1) || ' '}</td></tr>;
        })}</tbody></table>
      </div>;
    })}
  </div>;
}

/** Slides up over the lower part of the screen; a tap outside or Escape closes it. */
function BottomSheet({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  return <div className="absolute inset-0 z-30 flex flex-col justify-end" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
    <button type="button" aria-label="Close" className="flex-1 border-0 bg-black/50 p-0" onClick={onClose} />
    <section role="dialog" aria-label={title} className="flex max-h-[80%] flex-col rounded-t-[22px] bg-raised pb-6">
      <span aria-hidden="true" className="mx-auto mt-2 h-1 w-8 shrink-0 rounded-sm bg-edge" />
      <h2 className="m-0 px-4 pt-3 pb-2 text-ui font-semibold">{title}</h2>
      <div className="min-h-0 overflow-auto px-2">{children}</div>
    </section>
  </div>;
}

function SheetRow({ icon, label, detail, danger, onClick }: { icon: ReactNode; label: string; detail?: ReactNode; danger?: boolean; onClick(): void }) {
  return <BaseButton type="button" onClick={onClick} className={`flex min-h-12 w-full items-center justify-start gap-3 rounded-field border-0 bg-transparent px-3 text-start text-ui font-normal ${danger ? 'text-danger' : 'text-ink'}`}>
    {icon}<span className="min-w-0 flex-1 truncate">{label}</span>{detail}
  </BaseButton>;
}

function Phone({ name, start = [], sheet: startSheet, source: startSource = 'uncommitted' }: { name: string; start?: string[]; sheet?: Sheet; source?: Source }) {
  const [source, setSource] = useState<Source>(startSource);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(start));
  const [read, setRead] = useState<ReadonlySet<string>>(new Set(start));
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set(['notes/todo.txt']));
  const [sheet, setSheet] = useState<Sheet | undefined>(startSheet);
  const [menu, setMenu] = useState<Change>(changes[0]!);
  const [commit, setCommit] = useState<string | undefined>(commits[0]!.hash);
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState('');
  const list = source === 'turn' ? changes.filter(({ turn }) => turn) : changes;
  const picking = source === 'uncommitted';
  const picked = list.filter(({ path }) => !left.has(path));
  const unread = list.filter(({ path }) => !read.has(path)).length;
  const include = (path: string) => setLeft((now) => { const next = new Set(now); if (!next.delete(path)) next.add(path); return next; });
  const toggle = (path: string) => {
    setRead((now) => new Set(now).add(path));
    setOpen((now) => { const next = new Set(now); if (!next.delete(path)) next.add(path); return next; });
  };
  const close = () => setSheet(undefined);

  const fileRow = (file: Change) => <section key={file.path} data-file={file.path} aria-label={base(file.path)}>
    <div className="row">
      {picking && <span className="tap grid shrink-0 place-items-center"><Checkbox aria-label={`Include ${base(file.path)} in the commit`} checked={!left.has(file.path)} onCheckedChange={() => include(file.path)}><CheckboxIndicator /></Checkbox></span>}
      <BaseButton type="button" className="open" aria-expanded={open.has(file.path)} onClick={() => toggle(file.path)}>
        <FileTypeIcon path={file.path} />
        <span className="grid min-w-0 flex-1">
          <span className={`truncate ${read.has(file.path) ? '' : 'font-semibold'} ${file.status === 'D' ? 'line-through' : ''}`}>{base(file.path)}</span>
          <span className="truncate text-xs text-subtle">{folder(file.path)}</span>
        </span>
        <span className="grid shrink-0 justify-items-end"><Counts list={[file]} /><span className={`text-caption ${read.has(file.path) ? 'text-subtle' : 'text-info'}`}>{[read.has(file.path) ? '' : 'Unread', words[file.status]].filter(Boolean).join(', ')}</span></span>
      </BaseButton>
      <IconButton label={`Actions for ${base(file.path)}`} className="tap" onClick={() => { setMenu(file); setSheet('file'); }}><EllipsisIcon size={20} /></IconButton>
    </div>
    {open.has(file.path) && <Diff file={file} />}
  </section>;

  return <figure className="m-0 grid gap-2">
    <figcaption className="text-xs text-subtle">{name}</figcaption>
    <div className="phone">
      <header className="flex shrink-0 items-center justify-between px-3 pt-3 pb-2">
        <span className="float"><IconButton label="Back to chat" className="tap"><PanelRightCloseIcon size={20} /></IconButton></span>
        <span className="float flex min-h-11 items-center gap-2 px-4 text-xs font-semibold"><BranchIcon size={16} />sidebar-rows<Chevron /></span>
        <span className="float"><IconButton label="More options" className="tap" aria-haspopup="dialog" onClick={() => setSheet('actions')}><EllipsisIcon size={20} /></IconButton></span>
      </header>
      <div className="grid shrink-0 gap-2 px-3 pb-2" style={{ borderBottom: '1px solid var(--color-line)' }}>
        <div className="tabs"><Segments label="Changes shown" value={source} onChange={setSource} options={[{ value: 'uncommitted', label: 'Uncommitted' }, { value: 'turn', label: 'Last turn' }, { value: 'commits', label: 'Commits' }]} /></div>
        {source === 'commits' ? <p className="m-0 flex min-h-11 items-center gap-3 px-1 text-xs text-subtle"><span>{commits.length} commits</span><span>Up to date</span><span>Last commit 4m ago</span></p>
          : <div className="flex items-center gap-1">
            {picking && <span className="tap grid place-items-center"><Checkbox aria-label="Include every file in the commit" checked={picked.length === list.length ? true : picked.length ? 'indeterminate' : false} onCheckedChange={() => setLeft(picked.length === list.length ? new Set(list.map(({ path }) => path)) : new Set())}><CheckboxIndicator /></Checkbox></span>}
            <p className="m-0 grid min-w-0 flex-1 px-1 text-xs">
              <span className="flex gap-2"><span className="font-semibold">{list.length} files</span><Counts list={list} />{unread > 0 && <span className="text-info">{unread} unread</span>}</span>
              <span className="truncate text-subtle">Up to date, last commit 1d ago</span>
            </p>
            <IconButton label="File tree" className="tap" onClick={() => setSheet('tree')}><FilesPanelIcon size={20} /></IconButton>
          </div>}
      </div>

      {/* Ends clear of the action bar and the dock. */}
      <div className="min-h-0 flex-1 overflow-auto pb-40">
        {source !== 'commits' ? list.map(fileRow) : commits.map((entry) => <section key={entry.hash} aria-label={entry.title}>
          <div className="row">
            <BaseButton type="button" className="open ps-3!" aria-expanded={commit === entry.hash} onClick={() => setCommit(commit === entry.hash ? undefined : entry.hash)}>
              <Chevron open={commit === entry.hash} />
              <span className="grid min-w-0 flex-1"><span className="truncate">{entry.title}</span><span className="text-xs text-subtle"><span className="font-mono">{entry.hash}</span>, {entry.age}</span></span>
            </BaseButton>
          </div>
          {commit === entry.hash && <div className="ps-3">{entry.files.map((index) => changes[index]!).map((file) => <section key={file.path}>
            <div className="row"><BaseButton type="button" className="open" aria-expanded={open.has(`${entry.hash}:${file.path}`)} onClick={() => toggle(`${entry.hash}:${file.path}`)}>
              <FileTypeIcon path={file.path} /><span className="min-w-0 flex-1 truncate">{base(file.path)}</span><Counts list={[file]} /></BaseButton></div>
            {open.has(`${entry.hash}:${file.path}`) && <Diff file={file} />}
          </section>)}</div>}
        </section>)}
      </div>

      {source !== 'commits' && <div className="float absolute inset-x-3 z-20 flex items-center gap-1 p-1" style={{ bottom: 88 }}>
        {picking && <>
          <IconButton label="Fetch" className="tap"><ArrowDownIcon size={20} /></IconButton>
          <IconButton label="Stash changes" className="tap"><LayersIcon size={20} /></IconButton>
          <IconButton label="Commit to a new branch" className="tap"><ForkIcon size={20} /></IconButton>
          <IconButton label="Commit and push" className="tap"><ArrowUpIcon size={20} /></IconButton>
        </>}
        <Button variant="primary" className="min-h-11! min-w-0 flex-1" disabled={picking && !picked.length} onClick={() => { if (!picking) setSource('uncommitted'); setSheet('commit'); }}><CheckIcon size={16} />{picking ? `Commit ${picked.length} files` : 'Commit these files'}</Button>
      </div>}
      <nav aria-label="Workspace views" className="dock float absolute inset-x-3 bottom-4 z-20 flex p-1">
        <BaseButton type="button" aria-current="page"><DiffIcon size={20} />Changes</BaseButton>
        <BaseButton type="button"><FolderIcon size={20} />Files</BaseButton>
        <BaseButton type="button"><TerminalIcon size={20} />Terminal</BaseButton>
        <BaseButton type="button"><BlocksIcon size={20} />Subagents</BaseButton>
        <BaseButton type="button"><PlusIcon size={20} />More</BaseButton>
      </nav>

      {sheet === 'tree' && <BottomSheet title="Changed files" onClose={close}>
        <div className="px-2 pb-2"><SearchField label="Filter files" page value={filter} onChange={(event) => setFilter(event.currentTarget.value)} /></div>
        {[...new Set(list.map(({ path }) => folder(path)))].map((parent) => {
          const inside = list.filter((file) => folder(file.path) === parent && file.path.toLowerCase().includes(filter.toLowerCase()));
          return inside.length > 0 && <section key={parent}>
            <h3 className="m-0 flex min-h-9 items-center gap-2 px-3 text-xs font-normal text-subtle"><FolderIcon size={16} />{parent}</h3>
            {inside.map((file) => <SheetRow key={file.path} icon={<FileTypeIcon path={file.path} />} label={base(file.path)} detail={<Counts list={[file]} />} onClick={() => {
              setOpen(new Set([file.path])); setRead((now) => new Set(now).add(file.path)); close();
              requestAnimationFrame(() => document.querySelector(`[data-file="${file.path}"]`)?.scrollIntoView({ block: 'nearest' }));
            }} />)}
          </section>;
        })}
      </BottomSheet>}
      {sheet === 'commit' && <BottomSheet title={`Commit ${picked.length} files to sidebar-rows`} onClose={close}>
        <div className="grid gap-2 px-2">
          <div className="relative"><Textarea aria-label="Commit message" rows={3} value={message} onChange={(event) => setMessage(event.currentTarget.value)} className="pe-12! text-ui" placeholder="Message, or leave empty for the agent to write" />
            <IconButton label="Write the message now" className="tap absolute! end-0 top-0" onClick={() => setMessage('Bring back New thread and Search in the sidebar')}><PencilIcon size={20} /></IconButton></div>
          <Button variant="primary" className="min-h-12!" onClick={close}><CheckIcon size={16} />Commit</Button>
          <Button variant="secondary" className="min-h-12!" onClick={close}><ArrowUpIcon size={16} />Commit and push</Button>
        </div>
      </BottomSheet>}
      {sheet === 'actions' && <BottomSheet title="More options" onClose={close}>
        <SheetRow icon={<CircleCheckIcon size={20} />} label="Mark all read" onClick={() => { setRead(new Set(list.map(({ path }) => path))); close(); }} />
        <SheetRow icon={<RetryIcon size={20} />} label="Refresh changes" onClick={close} />
      </BottomSheet>}
      {sheet === 'file' && <BottomSheet title={base(menu.path)} onClose={close}>
        <SheetRow icon={<FileTextIcon size={20} />} label="Open in Files" onClick={close} />
        <SheetRow icon={<EyeIcon size={20} />} label="Mark unread" onClick={() => { setRead((now) => new Set([...now].filter((path) => path !== menu.path))); close(); }} />
        <SheetRow icon={<CopyIcon size={20} />} label="Copy path" onClick={close} />
        <SheetRow icon={<TrashIcon size={20} />} label="Discard changes" danger onClick={close} />
      </BottomSheet>}
    </div>
  </figure>;
}

function App() {
  const [light, setLight] = useState(false);
  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);
  return <main className="min-h-dvh p-6">
    <header className="mb-4 flex items-center gap-2"><h1 className="m-0 me-4 text-title font-semibold">Changes on a phone</h1>
      <Button variant="secondary" aria-pressed={light} className="aria-pressed:bg-selected" onClick={() => setLight(!light)}>Light theme</Button></header>
    <div className="flex gap-6 overflow-x-auto pb-4">
      <Phone name="Files" />
      <Phone name="A file open" start={[changes[0]!.path]} />
      <Phone name="File tree" sheet="tree" />
      <Phone name="Commit" sheet="commit" />
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
