// A new header and file rows for the Changes tab. A: what you look at on top, where it goes at the bottom. B: both on top.
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowDownIcon, ArrowUpIcon, BaseButton, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, CircleCheckIcon, ClockIcon, CopyIcon, DiffIcon,
  EllipsisIcon, EyeIcon, FilesPanelIcon, FileTextIcon, FileTypeIcon, FlatTabs, FoldAllIcon, FolderTypeIcon, ForkIcon, GlobeIcon, IconButton, LayersIcon, MessageIcon, Modal, Notice,
  PencilIcon, RetryIcon, SearchField, SlidersIcon, StatusLabel, Textarea, TrashIcon, Tree, TreeGroup, TreeItem, TreeItemIndicator,
  TreeItemLabel, UndoIcon, UnfoldAllIcon, WrapIcon,
} from '../../src';
import { changes, commits } from '../changes-redesign/data';
import type { Change } from '../changes-redesign/data';
import './style.css';

type Source = 'uncommitted' | 'turn' | 'commits';
type Scene = 'changes' | 'push' | 'clean' | 'conflict';
const sources = {
  uncommitted: { label: 'Uncommitted', icon: <DiffIcon size={16} /> },
  turn: { label: 'Last turn', icon: <MessageIcon size={16} /> },
  commits: { label: 'Commits', icon: <ClockIcon size={16} /> },
};
type Design = 'footer' | 'top';
const marks = { M: ['Modified', 'text-positive'], A: ['Added', 'text-positive'], D: ['Deleted', 'text-danger'], U: ['Conflict', 'text-caution'] } as const;
const base = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const folder = (path: string) => path.slice(0, path.lastIndexOf('/'));
const files = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`;

function Counts({ list }: { list: Change[] }) {
  const sum = (key: 'added' | 'removed') => list.reduce((total, file) => total + file[key], 0);
  const [added, removed] = [sum('added'), sum('removed')];
  return <span className="flex shrink-0 gap-1 text-caption tabular-nums">
    {added > 0 && <span className="text-positive">+{added}</span>}{removed > 0 && <span className="text-danger">−{removed}</span>}
  </span>;
}

const token = /(\/\*.*?\*\/|\/\/.*$)|('[^']*'|"[^"]*"|`[^`]*`)|\b(import|from|export|function|const|return|boolean|string|true|false)\b|\b(\d[\d.]*)\b|\b([A-Za-z]\w*)(?=\()/g;
function Code({ text, plain }: { text: string; plain: boolean }) {
  if (plain) return text || ' ';
  const parts = [];
  let at = 0;
  for (const match of text.matchAll(token)) {
    parts.push(text.slice(at, match.index), <span key={match.index} className={['t-com', 't-str', 't-key', 't-num', 't-name'][match.slice(1).findIndex(Boolean)]}>{match[0]}</span>);
    at = match.index + match[0].length;
  }
  return <>{parts}{text.slice(at) || (parts.length ? '' : ' ')}</>;
}

function Diff({ file, split, wrap }: { file: Change; split: boolean; wrap: boolean }) {
  const plain = /\.(md|txt|css)$/.test(file.path);
  return <div role="region" aria-label={`Changes to ${base(file.path)}`} tabIndex={0} data-nowrap={!wrap || undefined} className="overflow-x-auto py-1">
    {file.hunks.map(([start, body], index) => {
      let [old, next] = [start, start];
      const lines = body.split('\n').map((line) => {
        const sign = line[0] ?? ' ';
        return { sign, text: line.slice(1), old: sign === '+' ? undefined : old++, next: sign === '-' ? undefined : next++ };
      });
      const rows: { left?: (typeof lines)[number]; right?: (typeof lines)[number] }[] = [];
      for (let i = 0; i < lines.length;) {
        if (lines[i]!.sign === ' ') { rows.push({ left: lines[i], right: lines[i] }); i++; continue; }
        const [gone, came] = [[], []] as [typeof lines, typeof lines];
        for (; i < lines.length && lines[i]!.sign !== ' '; i++) (lines[i]!.sign === '-' ? gone : came).push(lines[i]!);
        for (let j = 0; j < Math.max(gone.length, came.length); j++) rows.push({ left: gone[j], right: came[j] });
      }
      const side = (line: (typeof lines)[number] | undefined, number?: number) => <>
        <td className={`n ${line?.sign === '-' ? 'bg-danger-soft' : line?.sign === '+' ? 'bg-positive-soft' : ''}`}>{number}</td>
        <td className={`c ${line?.sign === '-' ? 'bg-danger-soft' : line?.sign === '+' ? 'bg-positive-soft' : ''}`}>{line && <Code text={line.text} plain={plain} />}</td></>;
      return <div key={start}>
        {start > 1 && <BaseButton className="flex h-7 w-full items-center justify-start gap-2 border-0 bg-transparent px-3 text-caption text-subtle hover:bg-raised hover:text-ink">
          <Chevron open={false} />{index ? start - file.hunks[index - 1]![0] - 7 : start - 1} unchanged lines</BaseButton>}
        <table className={`diff ${split ? 'min-w-[28rem]' : ''} ${split && wrap ? 'table-fixed' : ''}`}>
          {split && <colgroup><col className="w-10" /><col /><col className="w-10" /><col /></colgroup>}
          <tbody>{split ? rows.map(({ left, right }, row) => <tr key={row}>{side(left, left?.old)}{side(right, right?.next)}</tr>)
            : lines.map((line, row) => <tr key={row} data-sign={line.sign}>
              <td className="n">{line.next ?? line.old}</td><td className="s">{line.sign === '-' ? '−' : line.sign.trim()}</td>
              <td className="c"><Code text={line.text} plain={plain} /></td></tr>)}</tbody>
        </table>
      </div>;
    })}
  </div>;
}

type Node = { name: string; path: string; folders: Node[]; files: Change[] };
/** Files nested by folder; a folder holding only one folder shares its row. */
function nest(list: Change[]): Node {
  const root: Node = { name: '', path: '', folders: [], files: [] };
  for (const file of list) {
    let node = root;
    for (const part of folder(file.path).split('/')) {
      const path = `${node.path}/${part}`;
      let next = node.folders.find((entry) => entry.path === path);
      if (!next) node.folders.push(next = { name: part, path, folders: [], files: [] });
      node = next;
    }
    node.files.push(file);
  }
  const compact = (node: Node): Node => {
    while (!node.files.length && node.folders.length === 1) node = { ...node.folders[0]!, name: node.name ? `${node.name}/${node.folders[0]!.name}` : node.folders[0]!.name };
    return { ...node, folders: node.folders.map(compact) };
  };
  return { ...root, folders: root.folders.map(compact) };
}
const paths = (node: Node): string[] => node.folders.flatMap((child) => [child.path, ...paths(child)]);

function FileTree({ list, current, read, onOpen }: { list: Change[]; current?: string; read: ReadonlySet<string>; onOpen(path: string): void }) {
  const [filter, setFilter] = useState('');
  const [shut, setShut] = useState<string[]>([]);
  const shown = list.filter(({ path }) => path.toLowerCase().includes(filter.trim().toLowerCase()));
  const root = nest(shown);
  const open = paths(root).filter((path) => !shut.includes(path));
  const items = (node: Node): ReactNode => <>
    {node.folders.map((child) => <TreeItem key={child.path} value={child.path} label={child.name} branch className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className="tree-row"><TreeItemIndicator className="shrink-0 text-muted"><Chevron /></TreeItemIndicator>
        <FolderTypeIcon path={child.name} open={open.includes(child.path)} /><span title={child.name} className="min-w-0 truncate">{child.name}</span></TreeItemLabel>
      <TreeGroup className="ps-3">{items(child)}</TreeGroup></TreeItem>)}
    {node.files.map((file) => <TreeItem key={file.path} value={file.path} label={base(file.path)} branch={false} className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className="tree-row"><FileTypeIcon path={file.path} className="ms-4" />
        <span title={base(file.path)} className={`min-w-0 flex-1 truncate ${read.has(file.path) ? 'text-muted' : 'font-semibold'} ${file.status === 'D' ? 'line-through' : ''}`}>{base(file.path)}</span>
        {file.status === 'U' ? <span className="text-caption text-caution">Conflict</span> : <Counts list={[file]} />}</TreeItemLabel></TreeItem>)}
  </>;
  return <aside aria-label="File tree" className="flex min-h-0 flex-1 flex-col">
    <div className="shrink-0 p-2"><SearchField label="Filter files" shortcut="/" value={filter} onChange={(event) => setFilter(event.currentTarget.value)}
      onKeyDown={(event) => { if (event.key === 'Enter' && shown[0]) onOpen(shown[0].path); if (event.key === 'Escape') setFilter(''); }} /></div>
    <div className="min-h-0 flex-1 overflow-auto px-2 pb-3">
      {!shown.length ? <p role="status" className="px-2 text-xs text-muted">No files match</p>
        : <Tree aria-label="Changed files" activation="manual" expandOnPress expanded={open} value={current ?? ''} onExpandedChange={(now) => setShut(paths(root).filter((path) => !now.includes(path)))}
          onValueChange={(value) => { if (value && list.some(({ path }) => path === value)) onOpen(value); }}>{items(root)}</Tree>}
    </div>
  </aside>;
}

function Changes({ scene, onScene, agent, design }: { scene: Scene; onScene(scene: Scene): void; agent: boolean; design: Design }) {
  const conflict = scene === 'conflict';
  const all: Change[] = scene === 'changes' ? changes : conflict ? changes.slice(0, 3).map((file, index) => index < 2 ? { ...file, status: 'U' } : file) : [];
  const [source, setSource] = useState<Source>('uncommitted');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(changes.slice(0, 2).map(({ path }) => path)));
  const [read, setRead] = useState<ReadonlySet<string>>(new Set(open));
  const [current, setCurrent] = useState<string | undefined>(changes[0]!.path);
  const [openCommit, setOpenCommit] = useState<string | undefined>(commits[0]!.hash);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set(['notes/todo.txt']));
  const [message, setMessage] = useState('');
  const [committing, setCommitting] = useState(false);
  const [split, setSplit] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [treeChoice, setTree] = useState<boolean>();
  /** There is room for the tree beside the files. Until the person says, it shows only then. */
  const [roomy, setRoomy] = useState(false);
  const tree = treeChoice ?? roomy;
  const [discarding, setDiscarding] = useState<Change>();
  const root = useRef<HTMLElement>(null);

  const list = source === 'turn' ? changes.filter(({ turn }) => turn) : source === 'uncommitted' ? all : [];
  const past = source === 'commits';
  const log = commits.filter(({ pushed }) => pushed || scene === 'push' || scene === 'clean');
  const opened = past ? log.find(({ hash }) => hash === openCommit) : undefined;
  const files_ = past ? opened?.files.map((index) => changes[index]!) ?? [] : list;
  const picking = source === 'uncommitted' && !conflict && !past;
  const picked = list.filter(({ path }) => !left.has(path));
  const allOpen = files_.length > 0 && files_.every(({ path }) => open.has(path));

  const flip = (paths: string[], out: boolean) => setLeft((now) => { const next = new Set(now); for (const path of paths) if (out) next.add(path); else next.delete(path); return next; });
  const markRead = (path: string) => setRead((now) => new Set(now).add(path));
  function toggle(path: string) {
    setCurrent(path);
    if (!open.has(path)) markRead(path);
    setOpen((now) => { const next = new Set(now); if (!next.delete(path)) next.add(path); return next; });
  }
  /** From the tree or the keys: opens the file and brings it to the top. */
  function reveal(path: string) {
    setCurrent(path); markRead(path); setOpen((now) => new Set(now).add(path));
    // Over the files, the tree has done its job once a file is chosen.
    if (!roomy) setTree(false);
    requestAnimationFrame(() => {
      const row = root.current?.querySelector<HTMLElement>(`[data-file="${CSS.escape(path)}"]`);
      row?.scrollIntoView({ block: 'start' });
      row?.querySelector<HTMLElement>('[aria-expanded]')?.focus({ preventScroll: true });
    });
  }
  function choose(next: Source) { setSource(next); setCommitting(false); }
  function commit() { setMessage(''); setCommitting(false); choose('uncommitted'); onScene('push'); }
  function keys(event: KeyboardEvent) {
    if ((event.target as HTMLElement).closest('input, textarea, [role="menu"]')) return;
    const at = files_.findIndex(({ path }) => path === current);
    const next = event.key === 'j' ? files_[at + 1] : event.key === 'k' ? files_[at - 1] : undefined;
    if (next) reveal(next.path);
    else if (event.key === 'x' && picking && current) flip([current], !left.has(current));
    else if (event.key === 't') setTree(!tree);
    else if (event.key === '/') { setTree(true); requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus()); }
    else return;
    event.preventDefault();
  }
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoomy(entry!.contentRect.width >= 576));
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (committing) root.current?.querySelector('textarea')?.focus(); }, [committing]);

  const step = conflict ? undefined : scene === 'push' ? { label: 'Push 1 commit', icon: <ArrowUpIcon size={16} />, run: () => onScene('clean') }
    : scene === 'clean' ? { label: 'Open pull request', icon: <GlobeIcon size={16} />, run: () => {} }
    : source === 'turn' ? { label: 'Commit these files', icon: <CheckIcon size={16} />, run: () => { setLeft(new Set(changes.filter(({ turn }) => !turn).map(({ path }) => path))); choose('uncommitted'); setCommitting(true); } }
    : source === 'commits' ? { label: `Review ${files(all.length)}`, icon: <DiffIcon size={16} />, run: () => choose('uncommitted') }
    : { label: `Commit ${files(picked.length)}`, icon: <CheckIcon size={16} />, run: () => setCommitting(!committing) };
  const branch = <ActionMenu label="Branch" align="start" onAction={() => {}} trigger={<span className="flex min-w-0 max-w-full items-center gap-2 px-1 text-xs text-ink"><BranchIcon size={16} className="shrink-0 text-subtle" /><span className="min-w-0 truncate" title="sidebar-rows">sidebar-rows</span><Chevron /></span>}
    items={[{ value: 'a', label: 'sidebar-rows', icon: <BranchIcon size={16} />, checked: true }, { value: 'b', label: 'main', icon: <BranchIcon size={16} />, checked: false }, { value: 'c', label: 'New branch', icon: <ForkIcon size={16} />, separated: true }]} />;
  const unread = list.filter(({ path }) => !read.has(path)).length;
  const conflicts = list.filter(({ status }) => status === 'U').length;
  const ahead = scene === 'push' ? 1 : 0;
  // Every other Git action, one press from the next step.
  const gitMenu = <ActionMenu label="Git actions" trigger={<Chevron />} onAction={() => {}} items={[
    ...(scene === 'changes' ? [
      { value: 'push', label: 'Commit and push', icon: <ArrowUpIcon size={16} />, disabled: !picked.length },
      { value: 'branch', label: 'Commit to a new branch', icon: <ForkIcon size={16} />, disabled: !picked.length },
      { value: 'stash', label: 'Stash changes', icon: <LayersIcon size={16} /> },
    ] : []),
    { value: 'fetch', label: 'Fetch', icon: <ArrowDownIcon size={16} />, separated: scene === 'changes' },
  ]} />;
  const gitStep = <span className="ms-auto flex shrink-0 items-center gap-1">
    {step && <Button variant="primary" aria-expanded={step.label.startsWith('Commit ') && source === 'uncommitted' ? committing : undefined} disabled={picking && !picked.length} onClick={step.run}>{step.icon}{step.label}</Button>}
    {gitMenu}
  </span>;
  const where = <span className="flex min-w-48 flex-1 flex-wrap items-center gap-x-3 text-xs text-subtle">
    <span className="flex min-w-0 max-w-full [&>button]:min-w-0">{branch}</span>
    {conflict ? <span className="text-caution">Merging main</span>
      : ahead ? <span className="flex items-center gap-1 text-caution"><ArrowUpIcon size={12} />{ahead} to push</span>
      : <span>Up to date</span>}
    {agent && scene === 'changes' && <span className="text-info"><StatusLabel indicator="running">Agent editing</StatusLabel></span>}
  </span>;
  const view = <span className="ms-auto flex shrink-0 items-center gap-1">
    <ActionMenu label="View options" trigger={<SlidersIcon size={16} />} onAction={(value) => {
      if (value === 'unified' || value === 'split') setSplit(value === 'split');
      else if (value === 'wrap') setWrap(!wrap);
      else if (value === 'fold') setOpen(allOpen ? new Set() : new Set(files_.map(({ path }) => path)));
      else if (value === 'read') setRead(new Set(list.map(({ path }) => path)));
    }} items={[
      { value: 'unified', label: 'Unified', icon: <DiffIcon size={16} />, checked: !split },
      { value: 'split', label: 'Side by side', icon: <FilesPanelIcon size={16} />, checked: split },
      { value: 'wrap', label: 'Wrap long lines', icon: <WrapIcon size={16} />, checked: wrap },
      { value: 'fold', label: allOpen ? 'Collapse all' : 'Expand all', icon: allOpen ? <FoldAllIcon size={16} /> : <UnfoldAllIcon size={16} />, separated: true, disabled: past || !files_.length },
      { value: 'read', label: 'Mark all read', icon: <CircleCheckIcon size={16} />, disabled: past || !unread },
      { value: 'refresh', label: 'Refresh changes', icon: <RetryIcon size={16} /> },
    ]} />
    <IconButton label={tree ? 'Hide file tree' : 'Show file tree'} shortcut="T" side="bottom" aria-pressed={tree} onClick={() => setTree(!tree)}><FilesPanelIcon size={16} /></IconButton>
  </span>;
  const tabs = <span className="flex max-w-full min-w-0 overflow-x-auto"><FlatTabs tight label="Changes shown" value={source} onChange={choose} tabs={(Object.keys(sources) as Source[]).map((value) => ({ value, label: sources[value].label }))} /></span>;
  // One line under the tabs: the box that includes every file sits over the rows' boxes.
  const summary = <div className="flex min-h-control min-w-0 flex-1 flex-wrap items-center gap-x-3 text-xs text-subtle">
    {picking && list.length > 0 && <span className="-me-2 grid size-control shrink-0 place-items-center"><Checkbox aria-label="Include every file in the commit" checked={picked.length === list.length ? true : picked.length ? 'indeterminate' : false}
      onCheckedChange={() => flip(list.map(({ path }) => path), picked.length === list.length)}><CheckboxIndicator /></Checkbox></span>}
    {past ? <span className="px-2">{log.length} commits</span> : <>
      <span className={picking && list.length ? '' : 'px-2'}>{files(list.length)}</span>
      <Counts list={list} />
      {conflicts > 0 && <span className="text-caution">{conflicts} conflicts</span>}
      {unread > 0 && <span className="text-info">{unread} unread</span>}
      {source === 'turn' && <span>6m ago</span>}
    </>}
  </div>;
  const commitForm = committing && picking && <form className="grid gap-2 bg-sidebar p-2" onSubmit={(event) => { event.preventDefault(); commit(); }}>
    <div className="relative"><Textarea aria-label="Commit message" rows={2} value={message} onChange={(event) => setMessage(event.currentTarget.value)} className="h-14! min-h-0! pe-9! text-xs"
      placeholder="Message, or leave empty for the agent to write" onKeyDown={(event) => { if (event.key === 'Escape') setCommitting(false); if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) commit(); }} />
      <IconButton label="Write the message now" className="absolute! end-1 top-1" onClick={() => setMessage('Bring back New thread and Search in the sidebar')}><PencilIcon size={16} /></IconButton></div>
    <div className="flex justify-end gap-2"><Button type="button" onClick={() => setCommitting(false)}>Cancel</Button><Button type="submit" variant="primary">Commit</Button></div>
  </form>;
  const notice = conflict && <Notice form="strip" className="[&>p]:basis-48" tone="caution" title="2 files have conflicts." actions={<><Button variant="secondary" onClick={() => onScene('changes')}>Mark resolved</Button><Button>Abort merge</Button></>}>Fix the markers, then mark them resolved.</Notice>;
  const heading = <header className="rule-b shrink-0">
    {design === 'top' && <div className="rule-b flex flex-wrap items-center gap-2 p-2">{where}{gitStep}</div>}
    <div className="flex flex-wrap items-center gap-2 px-2 pt-2">{tabs}{view}</div>
    <div className="flex px-1 py-1">{summary}</div>
    {design === 'top' && commitForm}
    {notice}
  </header>;
  const footer = design === 'footer' && <footer className="shrink-0 border-t border-line">
    {commitForm}
    <div className="flex flex-wrap items-center gap-2 p-2">{where}{gitStep}</div>
  </footer>;

  const fileMenu = (file: Change) => <ActionMenu label={`Actions for ${base(file.path)}`} hint="File actions" trigger={<EllipsisIcon size={16} />}
    onAction={(value) => {
      if (value === 'copy') void navigator.clipboard.writeText(file.path);
      else if (value === 'discard') setDiscarding(file);
      else if (value === 'unread') setRead((now) => new Set([...now].filter((path) => path !== file.path)));
    }}
    items={[{ value: 'open', label: 'Open in Files', icon: <FileTextIcon size={16} />, disabled: file.status === 'D' }, { value: 'copy', label: 'Copy path', icon: <CopyIcon size={16} /> },
      ...(past ? [] : [{ value: 'unread', label: 'Mark unread', icon: <EyeIcon size={16} />, disabled: !read.has(file.path) }]),
      ...(source === 'uncommitted' && !past ? [{ value: 'discard', label: 'Discard changes', icon: <TrashIcon size={16} />, danger: true, separated: true }] : [])]} />;
  const fold = (file: Change) => {
    const shown = open.has(file.path);
    const seen = past || read.has(file.path);
    const [word, tone] = marks[file.status];
    return <section key={file.path} data-file={file.path} aria-label={base(file.path)}>
      <div className="fold-head" data-open={shown || undefined} data-current={(tree && file.path === current) || undefined}>
        {picking && <span className="grid size-control shrink-0 place-items-center"><Checkbox aria-label={`Include ${base(file.path)} in the commit`} checked={!left.has(file.path)} onCheckedChange={() => flip([file.path], !left.has(file.path))}><CheckboxIndicator /></Checkbox></span>}
        <BaseButton aria-expanded={shown} aria-label={`${base(file.path)}, ${word}, ${seen ? 'read' : 'unread'}`} title={file.path} onClick={() => toggle(file.path)}>
          <span className="text-subtle"><Chevron open={shown} /></span><FileTypeIcon path={file.path} />
          <span className={`min-w-0 truncate ${seen ? 'text-ink' : 'font-semibold'} ${file.status === 'D' ? 'line-through' : ''}`}>{base(file.path)}</span>
          {!seen && <span aria-hidden="true" className="size-2 shrink-0 rounded-sm bg-info" />}
          <span className="min-w-0 shrink-[99] truncate text-subtle @max-md:hidden">{folder(file.path)}</span>
          <span className="ms-auto flex shrink-0 items-center gap-2 ps-2"><Counts list={[file]} /><span aria-hidden="true" title={word} className={`w-3 text-center text-caption font-semibold ${tone}`}>{file.status}</span></span>
        </BaseButton>
        <span className="row-menu">{fileMenu(file)}</span>
      </div>
      {shown && <div className="rule-b"><Diff file={file} split={split} wrap={wrap} /></div>}
    </section>;
  };
  const commitMenu = (entry: (typeof commits)[number]) => <ActionMenu label={`Actions for ${entry.hash}`} hint="Commit actions" trigger={<EllipsisIcon size={16} />} onAction={() => {}}
    items={[{ value: 'copy', label: 'Copy hash', icon: <CopyIcon size={16} /> }, { value: 'undo', label: scene === 'push' && !entry.pushed ? 'Undo commit' : 'Revert commit', icon: <UndoIcon size={16} /> }]} />;
  const history = <>
    {log.map((entry) => <section key={entry.hash} aria-label={entry.title} className="fold">
      <div className="fold-head">
        <BaseButton aria-expanded={entry === opened} onClick={() => setOpenCommit(entry === opened ? undefined : entry.hash)}>
          <span className="text-subtle"><Chevron open={entry === opened} /></span><span title={entry.title} className={`min-w-0 truncate ${entry === opened ? 'font-semibold' : ''}`}>{entry.title}</span>
          <span className="ms-auto flex shrink-0 items-center gap-3 ps-1 text-caption text-subtle tabular-nums"><span className="font-mono @max-md:hidden">{entry.hash}</span>{entry.age}</span>
        </BaseButton>{commitMenu(entry)}
      </div>
      {entry === opened && <div className="ps-4">{files_.map(fold)}</div>}
    </section>)}
  </>;

  const panel = <FileTree key={opened?.hash ?? source} list={files_} current={current} read={past ? new Set(files_.map(({ path }) => path)) : read} onOpen={reveal} />;
  return <section ref={root} aria-label="Changes" onKeyDown={keys} className="@container flex min-h-0 flex-1 flex-col">
    {heading}
    <div className="relative flex min-h-0 flex-1">
      <div className="@container min-h-0 min-w-0 flex-1 overflow-auto pb-3">{past ? history : list.length ? list.map(fold) : <p role="status" className="p-3 text-xs text-muted">{source === 'turn' ? 'The last turn edited no files' : 'Everything is committed'}</p>}</div>
      {/* The same column on the right; with no room beside the files it lies over them. */}
      {tree && <div className="absolute inset-y-0 end-0 z-20 flex w-[min(18rem,85%)] flex-col border-s border-line bg-canvas shadow-overlay @xl:static @xl:w-72 @xl:shrink-0 @xl:shadow-none">{panel}</div>}
    </div>
    {footer}
    <Modal title="Discard changes?" open={Boolean(discarding)} onOpenChange={(next) => { if (!next) setDiscarding(undefined); }}>
      <p className="mt-2 text-ui text-muted wrap-anywhere">Your uncommitted changes to {discarding && base(discarding.path)} are removed. This cannot be undone.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setDiscarding(undefined)}>Cancel</Button><Button variant="danger" onClick={() => setDiscarding(undefined)}>Discard</Button></div>
    </Modal>
  </section>;
}

const narrowest = 288;

function App() {
  const [scene, setScene] = useState<Scene>('changes');
  const [agent, setAgent] = useState(false);
  const [light, setLight] = useState(false);
  const [design, setDesign] = useState<Design>('footer');
  /** The pane's width; unset, it fills the page. */
  const [width, setWidth] = useState<number>();
  const [actual, setActual] = useState(0);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark'; }, [light]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setActual(Math.round(entry!.borderBoxSize[0]!.inlineSize)));
    observer.observe(pane.current!);
    return () => observer.disconnect();
  }, []);
  const resize = (next: number) => setWidth(Math.max(narrowest, next));
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] gap-4 p-6">
    <header className="flex flex-wrap items-center gap-2">
      <h1 className="me-4 text-title font-semibold">Changes header and rows</h1>
      <FlatTabs label="Design" value={design} onChange={setDesign} tabs={[{ value: 'footer', label: 'A: Git at the bottom' }, { value: 'top', label: 'B: Git on top' }]} />
      <FlatTabs label="State" value={scene} onChange={setScene} tabs={[{ value: 'changes', label: 'To commit' }, { value: 'push', label: 'To push' }, { value: 'clean', label: 'Pushed' }, { value: 'conflict', label: 'Conflicts' }]} />
      <span className="flex-1" />
      <span className="text-xs tabular-nums text-subtle">{actual} px</span>
      {([[288, '288'], [480, '480'], [720, '720'], [undefined, 'Full']] as const).map(([value, label]) => <Button key={label} variant="secondary" aria-pressed={width === value} className="aria-pressed:bg-selected" onClick={() => setWidth(value)}>{label}</Button>)}
      <Button variant="secondary" aria-pressed={agent} className="aria-pressed:bg-selected" onClick={() => setAgent(!agent)}>Agent working</Button>
      <Button variant="secondary" aria-pressed={light} className="aria-pressed:bg-selected" onClick={() => setLight(!light)}>Light theme</Button>
    </header>
    <div className="flex min-h-0 min-w-0 justify-end">
      <div role="separator" aria-label="Resize pane" aria-orientation="vertical" aria-valuenow={actual} tabIndex={0} className="grid w-3 shrink-0 cursor-col-resize touch-none place-items-center"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(pane.current!.getBoundingClientRect().right - event.clientX); }}
        onKeyDown={(event) => { if (event.key === 'ArrowLeft') resize(actual + 32); if (event.key === 'ArrowRight') resize(actual - 32); }}>
        <span aria-hidden="true" className="h-8 w-1 rounded-sm bg-edge" />
      </div>
      <div ref={pane} className="frame min-w-0" style={{ width: width ?? '100%' }}><Changes key={scene} scene={scene} onScene={setScene} agent={agent} design={design} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
