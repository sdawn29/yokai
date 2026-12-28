import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { turnPatches } from '@yokai/workbench-contract';
import type { ViewAction, ViewBlock } from '@yokai/workbench-contract';
import {
  ArrowRightIcon, BranchIcon, Button, Card, Checkbox, CheckboxIndicator, Chevron, ChevronLeftIcon, ClockIcon, CopyButton, FilesPanelIcon,
  FolderIcon, ListChecksIcon, MessageIcon, PencilIcon, RetryIcon, UserIcon, DiffIcon, EmptyState, FileTypeIcon, FlatTabs, GlobeIcon, IconButton,
  Loading, Notice, PageGroup, PageHeading, SearchField, Segments, Select, Spinner, StatusLabel, SwitchRow, TextareaField, TextField, Collapsible,
  CollapsiblePanel, CollapsibleTrigger, PlainButton,
} from '@yokai/ui';
import { diffLineStyle, MarkdownReply } from '../../sessions';
import { blockKeys } from '../screen-state';
import { RowTree } from './row-tree';
import type { Bones } from '../screen-state';
import type { Screen } from './view-screen';

type Of<Type extends ViewBlock['type']> = Extract<ViewBlock, { type: Type }>;
const variants = { primary: 'primary', secondary: 'secondary', danger: 'danger' } as const;

const icons = { branch: BranchIcon, checks: ListChecksIcon, user: UserIcon, folder: FolderIcon, refresh: RetryIcon, edit: PencilIcon,
  comment: MessageIcon, clock: ClockIcon, diff: DiffIcon };

/** Where a `jump` lands. */
const place = (id: string | undefined) => id === undefined ? undefined : `block ${id}`;
function jumpTo(from: Element, id: string) {
  from.closest('[data-extension-view]')?.querySelector(`[data-place="${CSS.escape(place(id)!)}"]`)?.scrollIntoView({ block: 'start' });
}

/** An icon on the first line of the text beside it. */
function LeadIcon({ name }: { name: keyof typeof icons }) {
  const Icon = icons[name];
  return <span className="flex h-lh shrink-0 items-center self-start text-ui text-subtle"><Icon size={16} /></span>;
}

type Fact = Of<'facts'>['items'][number];
function Facts({ items }: { items: readonly Fact[] }) {
  return <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
    {items.map(({ text, icon, state }, index) => {
      const Icon = icon && icons[icon];
      return state ? <StatusLabel key={index} indicator={state}>{text}</StatusLabel>
        : <span key={index} className="flex min-w-0 items-center gap-2 wrap-anywhere">{Icon && <Icon size={12} className="shrink-0" aria-hidden="true" />}{text}</span>;
    })}
  </span>;
}

function Actions({ actions, screen, row }: { actions?: ViewAction[]; screen: Screen; row?: { list: string; id: string } }) {
  if (!actions?.length) return null;
  return <div className="flex flex-wrap gap-2">
    {actions.map(({ id, label, style, link, icon, jump }) => {
      const press = (detail: number, target: Element) => {
        if (detail > 1) return;
        if (jump) jumpTo(target, jump);
        else if (link) screen.open(link);
        else screen.act({ action: id, ...(row && { row }) });
      };
      const disabled = !link && !jump && screen.pending;
      const Icon = icon && icons[icon];
      return Icon
        ? <IconButton key={id} label={label} disabled={disabled} onClick={(event) => press(event.detail, event.currentTarget)}>
          {icon === 'refresh' && screen.spinning ? <Spinner /> : <Icon size={16} />}</IconButton>
        : <Button key={id} variant={variants[style ?? 'secondary']} disabled={disabled} onClick={(event) => press(event.detail, event.currentTarget)}>{label}</Button>;
    })}
  </div>;
}

function RowText({ row, loading }: { row: Of<'list'>['rows'][number]; loading?: boolean }) {
  return <>
    {row.icon && <LeadIcon name={row.icon} />}
    {row.lines && <span className="flex h-lh shrink-0 items-center self-start text-ui"><FileTypeIcon path={row.title} size={16} /></span>}
    {/* The basis keeps the words readable: what does not fit beside them wraps below. */}
    <span className={`grid min-w-0 flex-1 ${row.lines ? '' : 'basis-40'}`}>
      <span className="text-ui wrap-anywhere">{row.title}</span>
      {row.meta && <span className="text-xs text-subtle wrap-anywhere">{row.meta}</span>}
      {row.facts && <span className="pt-1"><Facts items={row.facts} /></span>}
    </span>
    {loading ? <Spinner /> : row.lines && <span className="flex shrink-0 gap-1 text-xs tabular-nums">
      <span className="text-positive">+{row.lines.added}</span><span className="text-danger">−{row.lines.removed}</span>
    </span>}
    {row.status && <StatusLabel indicator={row.status.state} tint>{row.status.text}</StatusLabel>}
  </>;
}

type Row = Of<'list'>['rows'][number];

/** What is said about a row. Its code is left out while the row's own diff is open. */
function RowNote({ note, list, open, screen }: { note: NonNullable<Row['notes']>[number]; list: string; open: boolean; screen: Screen }) {
  const { field } = note;
  return <div className="rule-t bg-raised/40">
    <div className="flex items-start gap-2 p-3">
      {note.selected !== undefined && <span className="flex h-lh items-center text-ui"><Checkbox aria-label={`Select ${note.title}`}
        checked={screen.ticked[list]?.includes(note.id) ?? false}
        onCheckedChange={(on) => screen.setTicked(list, note.id, on === true)}><CheckboxIndicator /></Checkbox></span>}
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-ui font-semibold wrap-anywhere">{note.title}</span>
        {note.facts && <Facts items={note.facts} />}
        {!field && note.text && <p className="m-0 whitespace-pre-wrap text-ui text-muted wrap-anywhere">{note.text}</p>}
      </div>
      {!field && <span className="-my-1 flex"><Actions actions={note.actions} screen={screen} row={{ list, id: note.id }} /></span>}
    </div>
    {field && <div className="grid justify-items-end gap-2 px-3 pb-3 [&>:first-child]:w-full">
      <TextareaField label={field.label} rows={3} value={String(screen.values[field.id] ?? field.value)} onChange={(event) => screen.setValue(field.id, event.target.value)} />
      <Actions actions={note.actions} screen={screen} row={{ list, id: note.id }} />
    </div>}
    {!open && !field && note.diff && <DiffLines file={note.title} text={note.diff} />}
  </div>;
}

function List({ block, screen }: { block: Of<'list'>; screen: Screen }) {
  const [query, setQuery] = useState('');
  const [tree, setTree] = useState(block.tree === 'open');
  const heading = useId();
  const items = useRef<HTMLDivElement>(null);
  const ticked = screen.ticked[block.id] ?? [];
  const wanted = query.trim().toLowerCase();
  const rows = wanted ? block.rows.filter((row) => `${row.title} ${row.meta ?? ''}`.toLowerCase().includes(wanted)) : block.rows;
  const groups = [...new Set(rows.map((row) => row.group))];
  const press = (row: Row) => screen.act({ action: row.open!.id, row: { list: block.id, id: row.id } });
  const search = block.searchable && <SearchField page label={`Search ${block.label}`} value={query}
    onChange={(event) => setQuery(event.target.value)} />;
  const drawn = (shown: readonly Row[]) => <ul role="list" className="ui-inset overflow-hidden">
    {shown.map((row) => {
      const loading = screen.loading?.list === block.id && screen.loading.id === row.id;
      return <li key={row.id} data-row={row.id} className="scroll-mt-3 not-first:rule-t">
        <div className="ui-row flex-wrap">
          {block.selectable && <Checkbox aria-label={`Select ${row.title}`} checked={ticked.includes(row.id)}
            onCheckedChange={(on) => screen.setTicked(block.id, row.id, on === true)}><CheckboxIndicator /></Checkbox>}
          {row.open
            ? <PlainButton disabled={screen.pending} aria-expanded={row.lines ? Boolean(row.diff) : undefined}
              onClick={(event) => { if (event.detail <= 1) press(row); }}
              className="ui-press flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-2 rounded-field border-0 bg-transparent p-0 text-start text-ink">
              <RowText row={row} loading={loading} />
            </PlainButton>
            : <RowText row={row} />}
          <Actions actions={row.actions} screen={screen} row={{ list: block.id, id: row.id }} />
        </div>
        {row.text && <p className="rule-t m-0 px-3 py-2 text-ui text-muted wrap-anywhere whitespace-pre-wrap">{row.text}</p>}
        {loading ? <div role="status" aria-label="Loading changes" className="rule-t grid gap-2 p-3"><Bone width="w-4/5" /><Bone /><Bone width="w-3/5" /></div>
          : row.diff !== undefined && <DiffLines file={row.title} text={row.diff} />}
        {row.notes?.map((note) => <RowNote key={note.id} note={note} list={block.id} open={row.diff !== undefined} screen={screen} />)}
      </li>;
    })}
  </ul>;
  if (block.tree) {
    return <div className="@container"><PageGroup label={block.label} id={heading}
      action={<IconButton label={tree ? 'Hide file tree' : 'Show file tree'} aria-pressed={tree} onClick={() => setTree(!tree)}><FilesPanelIcon size={16} /></IconButton>}>
      {search}
      <div ref={items} className={`grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-3 ${tree ? '@[30rem]:grid-cols-[12rem_minmax(0,1fr)]' : ''}`}>
        {tree && <div className="ui-inset min-w-0 p-1 @[30rem]:sticky @[30rem]:top-0"><RowTree rows={rows} onChoose={(row) => {
          if (row.open && row.diff === undefined && !screen.pending) press(row);
          items.current?.querySelector(`[data-row="${CSS.escape(row.id)}"]`)?.scrollIntoView({ block: 'start' });
        }} /></div>}
        {drawn(rows)}
      </div>
    </PageGroup></div>;
  }
  if (groups.length > 1 || groups[0] !== undefined) {
    return <div className="grid min-w-0 gap-3">{search}
      {groups.map((group, index) => <PageGroup key={group ?? ''} label={group ?? block.label} id={`${heading}${index}`}>{drawn(rows.filter((row) => row.group === group))}</PageGroup>)}</div>;
  }
  return <PageGroup label={block.label} id={heading}>{search}{drawn(rows)}</PageGroup>;
}

function Thread({ block }: { block: Of<'thread'> }) {
  const [chosen, setOpen] = useState(!block.resolved);
  // An unresolved thread has no row to open it with, so it is always open.
  const open = chosen || !block.resolved;
  const file = block.file && `${block.file}${block.line ? `:${block.line}` : ''}`;
  const title = <>
    <span className="min-w-0 flex-1 text-start">{file
      ? <span className="flex items-start gap-2 text-xs"><span className="flex h-lh shrink-0 items-center"><FileTypeIcon path={block.file!} size={16} /></span><code className="text-muted wrap-anywhere">{file}</code></span>
      : <span className="text-xs text-muted">Not on a file</span>}</span>
    {block.resolved !== undefined && <StatusLabel indicator={block.resolved ? 'on' : 'attention'}>{block.resolved ? 'Resolved' : 'Unresolved'}</StatusLabel>}
  </>;
  return <Collapsible open={open} onOpenChange={setOpen} render={<article />} className="ui-inset min-w-0 overflow-hidden">
    {block.resolved ? <CollapsibleTrigger
      className="ui-press ui-row w-full border-0 bg-transparent text-start font-normal text-ink after:hidden hover:bg-raised">{title}<Chevron open={open} /></CollapsibleTrigger>
      : (file || block.resolved !== undefined) && <div className="ui-row">{title}</div>}
    <CollapsiblePanel>
      {block.diff ? <DiffLines file={file ?? 'the change'} text={block.diff} />
        : block.outdated && <p className="rule-t m-0 px-3 py-2 text-xs text-subtle">Made on an earlier commit</p>}
      {block.comments.map((comment, index) => <div key={index} aria-busy={comment.sending} className={`grid gap-1 p-3 not-first:rule-t ${comment.sending ? 'opacity-60' : ''}`}>
        <span className="flex items-center gap-2 text-xs text-subtle"><span className="font-semibold text-ink">{comment.author}</span>{comment.sending ? <><Spinner />Posting</> : comment.time}</span>
        {comment.markdown ? <div className="min-w-0"><MarkdownReply text={comment.text} /></div>
          : <p className="m-0 whitespace-pre-wrap text-ui text-muted wrap-anywhere">{comment.text}</p>}
      </div>)}
    </CollapsiblePanel>
  </Collapsible>;
}

function Field({ block, screen }: { block: Of<'field'>; screen: Screen }) {
  const value = screen.values[block.id] ?? block.value;
  const change = (next: string | boolean) => screen.setValue(block.id, next);
  if (block.kind === 'switch') return <SwitchRow label={block.label} checked={value === true} onChange={change} />;
  const text = String(value);
  if (block.kind === 'text') return <TextField label={block.label} value={text} onChange={(event) => change(event.target.value)} />;
  if (block.kind === 'textarea') {
    return <TextareaField label={block.label} rows={4} value={text} onChange={(event) => change(event.target.value)} />;
  }
  const options = block.options ?? [];
  // Tabs that do not fit a narrow pane wrap; none is cut off.
  if (block.kind === 'tabs') return <div className="min-w-0 [&_[role=tablist]]:flex-wrap">
    <FlatTabs tight label={block.label} value={text} onChange={change}
      tabs={options.map(({ value, label, suffix }) => ({ value, label, suffix }))} />
  </div>;
  return <div className="grid min-w-0 justify-items-start gap-1">
    <span className="text-xs font-semibold" aria-hidden="true">{block.label}</span>
    {block.kind === 'select'
      ? <Select variant="filled" label={block.label} value={text} items={options} onValueChange={change} />
      : <Segments label={block.label} value={text} options={options} onChange={change} />}
  </div>;
}

/** Unified diff text. Text that is not a diff is shown as written. */
function DiffLines({ file: name, text }: { file: string; text: string }) {
  const [file] = turnPatches(text.startsWith('@@') ? `--- a/file\n+++ b/file\n${text}` : text) ?? [];
  return <pre tabIndex={0} aria-label={`Changes to ${name}`} className="rule-t overflow-x-auto py-2 font-mono text-xs leading-5">
    {file ? file.hunks.flatMap((hunk) => hunk.lines).map((line) => <div key={line.key} className={`w-max min-w-full px-3 ${diffLineStyle[line.sign]}`}>
      {line.sign} {line.text}
    </div>) : <div className="px-3">{text}</div>}
  </pre>;
}

function Diff({ block }: { block: Of<'diff'> }) {
  return <Card icon={<DiffIcon size={16} aria-hidden="true" />} title={<code>{block.file}</code>}
    meta={block.line ? `line ${block.line}` : undefined}>
    <DiffLines file={block.file} text={block.text} />
  </Card>;
}

const Bone = ({ width = 'w-full', height = '' }: { width?: string; height?: string }) =>
  <span aria-hidden="true" className={`ui-skeleton ${width} ${height}`} />;

const textBones = <>
  <div className="grid gap-2"><Bone /><Bone width="w-4/5" /><Bone width="w-3/5" /></div>
  <Bone width="w-1/5" />
  <div className="ui-inset">{[0, 1].map((item) => <div key={item} className="grid gap-2 p-3 not-first:rule-t"><Bone width="w-2/5" /><Bone width="w-1/5" /></div>)}</div>
</>;
/** Each has the shape of what replaces it, so little moves when that arrives. */
const bones: Record<Bones['shape'], ReactNode> = {
  page: <><Bone width="w-1/5" height="h-5" /><Bone width="w-2/5" /><Bone width="w-3/5" /><Bone width="w-4/5" height="h-7" />{textBones}</>,
  text: textBones,
  list: <><Bone width="w-1/5" /><div className="ui-inset">{[0, 1, 2].map((item) => <div key={item} className="p-3 not-first:rule-t"><Bone width="w-3/5" /></div>)}</div></>,
  comments: <>{[0, 1].map((item) => <div key={item} className="grid gap-2"><Bone width="w-2/5" /><Bone /><Bone width="w-3/5" /></div>)}</>,
};

const minute = 60_000;
function age(at: number, now: number) {
  const minutes = Math.floor(Math.max(0, now - at) / minute);
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`;
}

/** How old what is shown is, kept true while it stays on screen. */
function Updated({ at, busy }: { at?: number; busy?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), minute / 2);
    return () => clearInterval(timer);
  }, []);
  return <span role="status" className="shrink-0 text-xs text-subtle">{busy ? 'Updating' : at === undefined ? '' : age(at, Math.max(now, at))}</span>;
}

export function Heading({ block, screen }: { block: Of<'heading'>; screen: Screen }) {
  const { back, link, refresh, icon } = block;
  if (!back && !link && !refresh) return <PageHeading title={block.title} description={block.description} />;
  const Icon = icon && icons[icon];
  const busy = refresh?.busy || screen.spinning;
  return <div className="flex items-center gap-1">
    {back && <IconButton label="Back" onClick={() => screen.back(back.id)}><ChevronLeftIcon size={16} /></IconButton>}
    {Icon && <span className="grid size-control shrink-0 place-items-center text-subtle"><Icon size={16} /></span>}
    <h2 className="m-0 min-w-0 flex-1 text-ui font-semibold wrap-anywhere">{block.title}</h2>
    {refresh && <Updated at={refresh.at} busy={busy} />}
    {refresh && <IconButton label="Refresh" disabled={screen.pending || busy} onClick={(event) => { if (event.detail <= 1) screen.act({ action: refresh.id }); }}>
      {busy ? <Spinner /> : <RetryIcon size={16} />}</IconButton>}
    {link && <IconButton label="Open in browser" onClick={() => screen.open(link)}><GlobeIcon size={16} /></IconButton>}
  </div>;
}

export function Footer({ block, screen }: { block: Of<'footer'>; screen: Screen }) {
  return <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
    {block.text && <span className="min-w-0 grow-[999] basis-24 text-xs text-subtle">{block.text}</span>}
    {/* Beside the words the buttons keep their size. On a line of their own they fill it, so both lines start together. */}
    <div className="flex grow justify-end [&>div]:grow [&_button]:grow"><Actions actions={block.actions} screen={screen} /></div>
  </div>;
}

function Text({ block, screen }: { block: Of<'text'>; screen: Screen }) {
  if (block.label) return <h3 data-place={place(block.id)} className="ui-group-label m-0 scroll-mt-3">{block.text}</h3>;
  if (block.strong) return <h3 className="m-0 min-w-0 text-base font-semibold wrap-anywhere">{block.text}</h3>;
  if (block.copy) return <div className="flex min-w-0 items-center gap-2">
    <code className="min-w-0 flex-1 text-xs wrap-anywhere">{block.text}</code>
    <CopyButton label="Copy command" onCopy={() => screen.copy(block.text)} />
  </div>;
  if (block.markdown) return <MarkdownReply text={block.text} />;
  const line = <p data-place={place(block.id)} className={`m-0 min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere ${block.quiet ? 'text-xs text-subtle' : 'text-ui'}`}>{block.text}</p>;
  if (!block.icon && !block.actions) return line;
  return <div className="flex min-w-0 items-center gap-2">
    <div className="flex min-w-0 flex-1 gap-2">
      {block.icon && <LeadIcon name={block.icon} />}
      {line}
    </div>
    <Actions actions={block.actions} screen={screen} />
  </div>;
}

function Block({ block, screen }: { block: ViewBlock | Bones; screen: Screen }) {
  switch (block.type) {
    case 'bones': return <div role="status" aria-label="Loading page" className="grid w-full content-start gap-3">{bones[block.shape]}</div>;
    case 'text': return <Text block={block} screen={screen} />;
    case 'heading': return <Heading block={block} screen={screen} />;
    case 'branches': return <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-subtle">
      <code className="text-muted wrap-anywhere">{block.source}</code>
      <ArrowRightIcon size={12} role="img" aria-label="into" aria-hidden={false} />
      <code className="text-muted wrap-anywhere">{block.target}</code>
      <CopyButton label="Copy branch name" onCopy={() => screen.copy(block.source)} />
    </div>;
    case 'comment': return <article className="grid min-w-0 justify-items-start gap-1">
      <span className="flex items-center gap-2 text-xs text-subtle">
        <MessageIcon size={12} aria-hidden="true" />
        <span><span className="font-semibold text-ink">{block.author}</span>, {block.time}</span>
      </span>
      {block.file && <code className="text-xs text-subtle wrap-anywhere">{block.file}</code>}
      {block.markdown ? <div className="w-full min-w-0"><MarkdownReply text={block.text} /></div>
        : <p className="m-0 whitespace-pre-wrap text-ui text-muted wrap-anywhere">{block.text}</p>}
    </article>;
    case 'status': return <div><StatusLabel indicator={block.state} tint>{block.text}</StatusLabel></div>;
    case 'notice': return <Notice tone={block.tone} title={block.title}
      actions={block.actions && <Actions actions={block.actions} screen={screen} />}>{block.text}</Notice>;
    case 'loading': return block.bones ? <div role="status" aria-label={block.text} className="grid w-full content-start gap-3">{bones[block.bones]}</div>
      : <Loading>{block.text}</Loading>;
    case 'empty': return <EmptyState title={block.title} description={block.description}
      action={block.actions && <Actions actions={block.actions} screen={screen} />} />;
    case 'facts': return <Facts items={block.items} />;
    case 'thread': return <Thread block={block} />;
    case 'footer': return <Footer block={block} screen={screen} />;
    case 'list': return <div data-place={place(block.id)} className="min-w-0 scroll-mt-3"><List block={block} screen={screen} /></div>;
    case 'field': return <div data-place={place(block.id)} className="min-w-0 scroll-mt-3"><Field block={block} screen={screen} /></div>;
    case 'diff': return <Diff block={block} />;
    case 'actions': return <Actions actions={block.actions} screen={screen} />;
    case 'command': return <div><Button variant="secondary" disabled={screen.pending}
      onClick={(event) => { if (event.detail <= 1) screen.command(block.commandId); }}>{block.label}</Button></div>;
    // A row or column in a row takes an equal share and drops to its own line when narrow.
    case 'row':
    case 'column': return <div style={{ gap: block.gap ?? 12, padding: block.padding, margin: block.margin }}
      className={block.type === 'row' ? 'flex min-w-0 flex-wrap items-start *:max-w-full [&>[data-container]]:flex-[1_1_12rem]' : 'flex min-w-0 flex-col *:min-w-0'}
      data-container><ViewBlocks blocks={block.blocks} screen={screen} /></div>;
    case 'columns': return <div className="@container">
      <div className="grid items-start gap-3 @[46rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-3"><ViewBlocks blocks={block.main} screen={screen} /></div>
        <div className="grid min-w-0 gap-3"><ViewBlocks blocks={block.side} screen={screen} /></div>
      </div>
    </div>;
  }
}

/** Blocks with an id keep their state when others come and go above them. */
export function ViewBlocks({ blocks, screen }: { blocks: readonly (ViewBlock | Bones)[]; screen: Screen }) {
  const keys = blockKeys(blocks);
  return blocks.map((block, index) => <Block key={keys[index]} block={block} screen={screen} />);
}
