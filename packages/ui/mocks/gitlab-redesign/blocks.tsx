// Draws view blocks the way the app does. What an extension would have to send is exactly this data.
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRightIcon, BranchIcon, Button, Checkbox, CheckboxIndicator, Chevron, ChevronLeftIcon, ClockIcon, CopyButton, DiffIcon, EmptyState, FilesPanelIcon, FileTypeIcon, FlatTabs, FolderIcon, FolderTypeIcon,
  GlobeIcon, IconButton, ListChecksIcon, MessageIcon, Notice, PageGroup, PencilIcon, RetryIcon, SearchField, Select, Spinner, StatusLabel, SwitchRow, TextareaField, TextField, UserIcon } from '../../src';

type State = 'on' | 'off' | 'running' | 'attention' | 'failed';
type Space = 0 | 4 | 8 | 12 | 16 | 24 | 32;
const icons = { branch: BranchIcon, checks: ListChecksIcon, user: UserIcon, folder: FolderIcon, comment: MessageIcon, clock: ClockIcon, diff: DiffIcon, edit: PencilIcon };
type Icon = keyof typeof icons;
/** A few words with an icon, or with a state's own shape. */
export type Fact = { text: string; icon?: Icon; state?: State };
export type Action = { id: string; label: string; style?: 'primary' | 'secondary' | 'danger'; icon?: 'edit' };
export type Row = { id: string; title: string; icon?: Icon; meta?: string; group?: string; facts?: Fact[]; status?: { text: string; state: State };
  open?: string; lines?: { added: number; removed: number }; diff?: string; notes?: Finding[]; actions?: Action[] };
/** Something said about a row, with a tick for what is sent on. */
export type Finding = { id: string; level: { text: string; state: State }; title: string; line: number; text: string; diff: string; editing?: boolean };
export type Note = { author: string; time: string; text: string; sending?: boolean };
export type Block =
  | { type: 'heading'; title: string; icon?: Icon; back?: boolean; link?: boolean; updated?: { at?: number; busy?: boolean; failed?: boolean } }
  | { type: 'text'; id?: string; text: string; strong?: boolean; quiet?: boolean; label?: boolean }
  | { type: 'facts'; items: Fact[] }
  | { type: 'branches'; source: string; target: string }
  | { type: 'row' | 'column'; blocks: Block[]; gap?: Space; padding?: Space; margin?: Space }
  | { type: 'field'; id: string; label: string; kind: 'tabs' | 'select' | 'text' | 'textarea' | 'switch'; value: string; options?: { value: string; label: string; suffix?: string }[] }
  | { type: 'list'; id: string; label: string; rows: Row[]; searchable?: boolean; tree?: 'open' | 'closed' }
  | { type: 'thread'; file?: string; resolved?: boolean; diff?: string; comments: Note[] }
  | { type: 'notice'; tone: 'info' | 'caution' | 'danger'; title: string; text: string; actions?: Action[] }
  | { type: 'empty'; title: string; description: string }
  | { type: 'actions' | 'footer'; actions: Action[]; text?: string; end?: boolean }
  | { type: 'bones'; shape: 'page' | 'list' | 'comments' | 'text' };
export type Press = { act(id: string, row?: string): void; set(id: string, value: string): void; loadingRow?: string; now: number };

const fresh = new Set(['facts', 'thread', 'footer']);

export function ago(at: number, now: number) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 5 ? 'just now' : seconds < 60 ? `${seconds} sec ago` : `${Math.round(seconds / 60)} min ago`;
}

const Lead = ({ icon }: { icon: Icon }) => {
  const Icon = icons[icon];
  return <span className="flex h-lh shrink-0 items-center self-start text-ui text-subtle"><Icon size={16} /></span>;
};

function Facts({ items }: { items: Fact[] }) {
  return <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
    {items.map(({ text, icon, state }) => {
      const Icon = icon && icons[icon];
      return state ? <StatusLabel key={text} indicator={state}>{text}</StatusLabel>
        : <span key={text} className="flex min-w-0 items-center gap-1 wrap-anywhere">{Icon && <Icon size={12} className="shrink-0" />}{text}</span>;
    })}
  </span>;
}

function Actions({ actions, press, row }: { actions: Action[]; press: Press; row?: string }) {
  return <>{actions.map(({ id, label, style, icon }) => icon
    ? <IconButton key={id} label={label} onClick={() => press.act(id, row)}><PencilIcon size={16} /></IconButton>
    : <Button key={id} variant={style ?? 'secondary'} onClick={() => press.act(id, row)}>{label}</Button>)}</>;
}

const Bone = ({ w = 'w-full', h = '' }: { w?: string; h?: string }) => <span aria-hidden="true" className={`ui-skeleton ${w} ${h}`} />;
const textBones = <><div className="ui-inset">{[0, 1, 2].map((n) => <div key={n} className="grid p-3 not-first:rule-t"><Bone w="w-2/5" /></div>)}</div><div className="grid gap-2"><Bone /><Bone w="w-4/5" /><Bone w="w-3/5" /></div></>;
const bones: Record<Extract<Block, { type: 'bones' }>['shape'], ReactNode> = {
  text: textBones,
  page: <><Bone w="w-3/5" /><Bone w="w-2/5" /><Bone w="w-4/5" h="h-7" />{textBones}</>,
  list: <div className="ui-inset">{[0, 1, 2].map((n) => <div key={n} className="grid gap-2 p-3 not-first:rule-t"><Bone w="w-3/5" /><Bone w="w-2/5" /></div>)}</div>,
  comments: <>{[0, 1].map((n) => <div key={n} className="ui-inset grid gap-2 p-3"><Bone w="w-2/5" /><Bone /><Bone w="w-3/5" /></div>)}</>,
};

const Diff = ({ text, name }: { text: string; name: string }) => <pre tabIndex={0} aria-label={`Changes to ${name}`} className="rule-t m-0 overflow-x-auto py-2 text-xs leading-5">
  {text.split('\n').map((line, n) => <div key={n} className={`w-max min-w-full px-3 ${line[0] === '+' ? 'bg-positive-soft' : line[0] === '-' ? 'bg-danger-soft' : ''}`}>{line}</div>)}</pre>;

function RowText({ row, loading }: { row: Row; loading: boolean }) {
  return <>
    {row.icon && <Lead icon={row.icon} />}
    {row.lines && <span className="flex h-lh shrink-0 items-center self-start text-ui"><FileTypeIcon path={row.title} size={16} /></span>}
    <span className="grid min-w-0 flex-1 gap-1">
      <span className="grid"><span className="text-ui wrap-anywhere">{row.title}</span>{row.meta && <span className="text-xs text-subtle wrap-anywhere">{row.meta}</span>}</span>
      {row.facts && <Facts items={row.facts} />}
    </span>
    {loading ? <Spinner /> : row.lines && <span className="font-mono text-xs"><span className="text-positive">+{row.lines.added}</span> <span className="text-danger">-{row.lines.removed}</span></span>}
    {row.status && <StatusLabel indicator={row.status.state}>{row.status.text}</StatusLabel>}
  </>;
}

/** One finding: a tick, what is wrong and where. Its code shows only while the file's own diff is closed. */
function FindingRow({ note, open, press }: { note: Finding; open: boolean; press: Press }) {
  const [on, setOn] = useState(true);
  return <div className="rule-t bg-raised/40">
    <div className="flex items-start gap-2 p-3">
      <span className="flex h-lh items-center text-ui"><Checkbox aria-label={`Send ${note.title}`} checked={on} onCheckedChange={(next) => setOn(next === true)}><CheckboxIndicator /></Checkbox></span>
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-ui font-semibold wrap-anywhere">{note.title}</span>
        <Facts items={[note.level, { text: `Line ${note.line}` }]} />
        {!note.editing && <p className="m-0 text-ui text-muted wrap-anywhere">{note.text}</p>}
      </div>
      {!note.editing && <IconButton label="Edit comment" onClick={() => press.act('edit', note.id)}><PencilIcon size={16} /></IconButton>}
    </div>
    {note.editing && <div className="grid justify-items-end gap-2 px-3 pb-3 [&>:first-child]:w-full"><TextareaField label="Comment" rows={3} value={note.text} onChange={(event) => press.set(`comment ${note.id}`, event.target.value)} />
      <Button variant="secondary" onClick={() => press.act('done')}>Done</Button></div>}
    {!open && !note.editing && <Diff name={note.title} text={note.diff} />}
  </div>;
}

type Folder = { name: string; folders: Folder[]; files: Row[] };
/** Folders from the rows' paths. A folder that only holds another is one line with it. */
function folded(rows: Row[]): Folder {
  const root: Folder = { name: '', folders: [], files: [] };
  for (const row of rows) {
    let at = root;
    for (const name of (row.meta ?? '').split('/').filter(Boolean)) {
      let next = at.folders.find((item) => item.name === name);
      if (!next) at.folders.push(next = { name, folders: [], files: [] });
      at = next;
    }
    at.files.push(row);
  }
  const join = (folder: Folder): Folder => {
    const folders = folder.folders.map(join);
    const [only] = folders;
    return folder.name && only && folders.length === 1 && !folder.files.length ? { ...only, name: `${folder.name}/${only.name}` } : { ...folder, folders };
  };
  return join(root);
}

const treeRow = 'ui-press flex h-7 w-full min-w-0 items-center gap-2 rounded-control border-0 bg-transparent pe-2 text-start text-ui text-ink hover:bg-raised aria-[current=true]:bg-selected';
function Branch({ folder, depth, jump }: { folder: Folder; depth: number; jump(row: Row): void }) {
  const [open, setOpen] = useState(true);
  const inset = (level: number) => ({ paddingInlineStart: 8 + level * 16 });
  const inner = folder.name ? depth + 1 : depth;
  return <>
    {folder.name && <li><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={treeRow} style={inset(depth)}>
      <Chevron open={open} /><FolderTypeIcon path={folder.name} size={16} open={open} /><span className="min-w-0 truncate">{folder.name}</span></button></li>}
    {open && <>{folder.folders.map((item) => <Branch key={item.name} folder={item} depth={inner} jump={jump} />)}
      {folder.files.map((row) => <li key={row.id}><button type="button" aria-current={row.diff !== undefined} onClick={() => jump(row)} className={treeRow} style={inset(inner)}>
        <span className="w-3 shrink-0" /><FileTypeIcon path={row.title} size={16} /><span className="min-w-0 flex-1 truncate">{row.title}</span>
        {row.notes?.map((note) => <StatusLabel key={note.id} indicator={note.level.state}><span className="sr-only">{note.level.text} finding</span></StatusLabel>)}</button></li>)}</>}
  </>;
}

function List({ block, press }: { block: Extract<Block, { type: 'list' }>; press: Press }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [tree, setTree] = useState(block.tree === 'open');
  const rows = block.rows.filter((row) => `${row.title} ${row.meta ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const groups = [...new Set(rows.map((row) => row.group))];
  const drawn = (some: Row[]) => <ul role="list" className="ui-inset overflow-hidden">{some.map((row) => <li key={row.id} id={block.tree && `file ${row.id}`} className="scroll-mt-3 not-first:rule-t">
    <div className={`ui-row flex items-start gap-2 ${row.open ? 'hover:bg-raised' : ''}`}>
      {row.open ? <button type="button" aria-expanded={row.lines ? row.diff !== undefined : undefined} onClick={() => press.act(row.open!, row.id)}
        className="ui-press flex min-w-0 flex-1 items-start gap-2 rounded-field border-0 bg-transparent p-0 text-start text-ink"><RowText row={row} loading={press.loadingRow === row.id} /></button>
        : <RowText row={row} loading={false} />}
      {row.actions && <Actions actions={row.actions} press={press} row={row.id} />}
    </div>
    {row.diff !== undefined && <Diff name={row.title} text={row.diff} />}
    {row.notes?.map((note) => <FindingRow key={note.id} note={note} open={row.diff !== undefined} press={press} />)}
  </li>)}</ul>;
  const jump = (row: Row) => {
    if (row.diff === undefined) press.act(row.open!, row.id);
    setTimeout(() => document.getElementById(`file ${row.id}`)?.scrollIntoView({ block: 'start' }));
  };
  if (block.tree) return <div className="@container"><PageGroup id={id} label={block.label} action={<IconButton label={tree ? 'Hide file tree' : 'Show file tree'} aria-pressed={tree} onClick={() => setTree(!tree)}><FilesPanelIcon size={16} /></IconButton>}>
    <div className={`grid items-start gap-3 ${tree ? '@[30rem]:grid-cols-[12rem_minmax(0,1fr)]' : ''}`}>
      {tree && <ul role="list" aria-label="File tree" className="ui-inset m-0 grid list-none p-1 @[30rem]:sticky @[30rem]:top-3"><Branch folder={folded(block.rows)} depth={0} jump={jump} /></ul>}
      {drawn(block.rows)}</div></PageGroup></div>;
  return <div className="grid gap-3">
    {block.searchable && <SearchField page label={`Search ${block.label}`} value={query} onChange={(event) => setQuery(event.target.value)} />}
    {groups.map((group, n) => <PageGroup key={group ?? ''} id={`${id}${n}`} label={group ?? block.label}>{drawn(rows.filter((row) => row.group === group))}</PageGroup>)}
    {!rows.length && <p className="m-0 text-ui text-muted">Nothing matches.</p>}
  </div>;
}

function Thread({ block }: { block: Extract<Block, { type: 'thread' }> }) {
  const [open, setOpen] = useState(!block.resolved);
  const title = <><span className="min-w-0 flex-1 text-start">{block.file ? <span className="flex items-start gap-2 text-xs"><span className="flex h-lh items-center"><FileTypeIcon path={block.file.replace(/:\d+$/, '')} size={16} /></span><code className="text-muted wrap-anywhere">{block.file}</code></span> : <span className="text-xs text-muted">On the request</span>}</span>
    {block.resolved !== undefined && <StatusLabel indicator={block.resolved ? 'on' : 'attention'}>{block.resolved ? 'Resolved' : 'Unresolved'}</StatusLabel>}</>;
  return <article className="ui-inset overflow-hidden">
    {block.resolved ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="ui-press ui-row flex w-full items-center gap-2 border-0 bg-transparent text-start text-ink hover:bg-raised">{title}<Chevron open={open} /></button>
      : (block.file || block.resolved !== undefined) && <div className="ui-row flex items-center gap-2">{title}</div>}
    {open && block.diff && <Diff name={block.file ?? ''} text={block.diff} />}
    {open && block.comments.map((note) => <div key={note.author + note.text} aria-busy={note.sending} className={`grid gap-1 p-3 not-first:rule-t ${note.sending ? 'opacity-60' : ''}`}>
      <span className="flex items-center gap-2 text-xs text-subtle"><b className="text-ink">{note.author}</b>{note.sending ? <><Spinner />Posting</> : note.time}</span>
      <p className="m-0 text-ui text-muted wrap-anywhere">{note.text}</p></div>)}
  </article>;
}

function Heading({ block, press }: { block: Extract<Block, { type: 'heading' }>; press: Press }) {
  const { updated } = block;
  const Icon = block.icon && icons[block.icon];
  return <div className="flex min-h-11 items-center gap-1 px-2">
    {block.back && <IconButton label="Back" onClick={() => press.act('back')}><ChevronLeftIcon size={16} /></IconButton>}
    {Icon && <span className="grid size-7 shrink-0 place-items-center text-subtle"><Icon size={16} /></span>}
    <h2 className="m-0 min-w-0 flex-1 text-ui font-semibold wrap-anywhere">{block.title}</h2>
    {updated && <span role="status" className="shrink-0 text-xs text-subtle">{updated.busy ? 'Updating' : updated.at ? ago(updated.at, press.now) : ''}</span>}
    {updated && <IconButton label="Refresh" onClick={() => press.act('refresh')}>{updated.busy ? <Spinner /> : <RetryIcon size={16} />}</IconButton>}
    {block.link && <IconButton label="Open in browser"><GlobeIcon size={16} /></IconButton>}
  </div>;
}

function Field({ block, press }: { block: Extract<Block, { type: 'field' }>; press: Press }) {
  const set = (value: string) => press.set(block.id, value);
  if (block.kind === 'tabs') return <div className="[&_[role=tab]]:gap-1 [&_[role=tab]]:px-2 [&_[role=tablist]]:flex-wrap"><FlatTabs label={block.label} value={block.value} onChange={set} tabs={block.options ?? []} /></div>;
  if (block.kind === 'switch') return <SwitchRow label={block.label} checked={block.value === 'on'} onChange={(on) => set(on ? 'on' : '')} />;
  if (block.kind === 'text') return <TextField label={block.label} value={block.value} onChange={(event) => set(event.target.value)} />;
  if (block.kind === 'textarea') return <TextareaField label={block.label} rows={4} value={block.value} onChange={(event) => set(event.target.value)} />;
  return <div className="grid justify-items-start gap-1"><span aria-hidden="true" className="text-xs font-semibold">{block.label}</span>
    <Select variant="filled" label={block.label} value={block.value} items={block.options ?? []} onValueChange={set} /></div>;
}

function Body({ block, press }: { block: Block; press: Press }) {
  switch (block.type) {
    case 'heading': return <Heading block={block} press={press} />;
    case 'text': return block.label ? <h3 className="ui-group-label m-0">{block.text}</h3> : block.strong ? <h3 className="m-0 text-base font-semibold wrap-anywhere">{block.text}</h3>
      : <p className={`m-0 min-w-0 wrap-anywhere ${block.quiet ? 'text-xs text-subtle' : 'text-ui'}`}>{block.text}</p>;
    case 'facts': return <Facts items={block.items} />;
    case 'branches': return <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs"><code className="text-muted">{block.source}</code>
      <ArrowRightIcon size={12} className="text-subtle" /><code className="text-muted">{block.target}</code><CopyButton label="Copy branch name" onCopy={async () => {}} /></div>;
    case 'field': return <Field block={block} press={press} />;
    case 'list': return <List block={block} press={press} />;
    case 'thread': return <Thread block={block} />;
    case 'notice': return <Notice tone={block.tone} title={block.title} actions={block.actions && <Actions actions={block.actions} press={press} />}>{block.text}</Notice>;
    case 'empty': return <EmptyState title={block.title} description={block.description} />;
    case 'actions': return <div className={`flex flex-wrap gap-2 ${block.end ? 'justify-end' : ''}`}><Actions actions={block.actions} press={press} /></div>;
    case 'footer': return <div className="rule-t flex flex-wrap items-center gap-2 p-3">
      <span className="min-w-0 flex-1 text-xs text-subtle">{block.text}</span><Actions actions={block.actions} press={press} /></div>;
    case 'bones': return <div role="status" aria-label="Loading" className="grid gap-3">{bones[block.shape]}</div>;
    case 'row':
    case 'column': return <div style={{ gap: block.gap ?? 12, padding: block.padding, margin: block.margin }} data-container
      className={block.type === 'row' ? 'flex min-w-0 flex-wrap items-start *:max-w-full [&>*:has(>[data-container])]:flex-[1_1_12rem]' : 'flex min-w-0 flex-col *:min-w-0'}>
      <Blocks blocks={block.blocks} press={press} /></div>;
  }
}

export function Blocks({ blocks, press }: { blocks: Block[]; press: Press }) {
  return blocks.map((block, n) => <div id={block.type === 'text' ? block.id : undefined} key={'id' in block && block.id ? block.id : `${block.type} ${n}`} data-block={block.type}
    data-new={fresh.has(block.type) || (block.type === 'heading' && block.updated) ? '' : undefined}><Body block={block} press={press} /></div>);
}
