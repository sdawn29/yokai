import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { turnPatches } from '@yokai/workbench-contract';
import type { ViewAction, ViewBlock } from '@yokai/workbench-contract';
import { ArrowRightIcon, BranchIcon, Button, Card, Checkbox, CheckboxIndicator, ChevronLeftIcon, CopyButton, FolderIcon, ListChecksIcon, MessageIcon, PencilIcon, RetryIcon, UserIcon, DiffIcon, EmptyState, FileTypeIcon,
  FlatTabs, GlobeIcon, IconButton, Loading, Notice, PageGroup, PageHeading, SearchField, Segments, Select, Spinner, StatusLabel, SwitchRow,
  TextareaField, TextField } from '@yokai/ui';
import { diffLineStyle, MarkdownReply } from '../../sessions';
import { blockKeys } from '../screen-state';
import type { Bones } from '../screen-state';
import type { Screen } from './view-screen';

type Of<Type extends ViewBlock['type']> = Extract<ViewBlock, { type: Type }>;
const variants = { primary: 'primary', secondary: 'secondary', danger: 'danger' } as const;

const icons = { branch: BranchIcon, checks: ListChecksIcon, user: UserIcon, folder: FolderIcon, refresh: RetryIcon, edit: PencilIcon };

/** An icon on the first line of the text beside it. */
function LeadIcon({ name }: { name: keyof typeof icons }) {
  const Icon = icons[name];
  return <span className="flex h-lh shrink-0 items-center self-start text-ui text-subtle"><Icon size={16} /></span>;
}

function Actions({ actions, screen, row }: { actions?: ViewAction[]; screen: Screen; row?: { list: string; id: string } }) {
  if (!actions?.length) return null;
  return <div className="flex flex-wrap gap-2">
    {actions.map(({ id, label, style, link, icon }) => {
      const press = (detail: number) => {
        if (detail > 1) return;
        if (link) screen.open(link);
        else screen.act({ action: id, ...(row && { row }) });
      };
      const disabled = !link && screen.pending;
      const Icon = icon && icons[icon];
      return Icon
        ? <IconButton key={id} label={label} disabled={disabled} onClick={(event) => press(event.detail)}>
          {icon === 'refresh' && screen.spinning ? <Spinner /> : <Icon size={16} />}</IconButton>
        : <Button key={id} variant={variants[style ?? 'secondary']} disabled={disabled} onClick={(event) => press(event.detail)}>{label}</Button>;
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
    </span>
    {loading ? <Spinner /> : row.lines && <span className="font-mono text-xs">
      <span className="text-positive">+{row.lines.added}</span> <span className="text-danger">-{row.lines.removed}</span>
    </span>}
    {row.status && <StatusLabel indicator={row.status.state} tint>{row.status.text}</StatusLabel>}
  </>;
}

function List({ block, screen }: { block: Of<'list'>; screen: Screen }) {
  const [query, setQuery] = useState('');
  const heading = useId();
  const ticked = screen.ticked[block.id] ?? [];
  const wanted = query.trim().toLowerCase();
  const rows = wanted ? block.rows.filter((row) => `${row.title} ${row.meta ?? ''}`.toLowerCase().includes(wanted)) : block.rows;
  return <PageGroup label={block.label} id={heading}>
    {block.searchable && <SearchField page label={`Search ${block.label}`} value={query}
      onChange={(event) => setQuery(event.target.value)} />}
    <ul role="list" className="ui-inset overflow-hidden">
      {rows.map((row) => {
        const loading = screen.loading?.list === block.id && screen.loading.id === row.id;
        return <li key={row.id} className="not-first:rule-t">
        <div className="ui-row flex-wrap">
          {block.selectable && <Checkbox aria-label={`Select ${row.title}`} checked={ticked.includes(row.id)}
            onCheckedChange={(on) => screen.setTicked(block.id, row.id, on === true)}><CheckboxIndicator /></Checkbox>}
          {row.open
            ? <button type="button" disabled={screen.pending} aria-expanded={row.lines ? Boolean(row.diff) : undefined}
              onClick={(event) => { if (event.detail <= 1) screen.act({ action: row.open!.id, row: { list: block.id, id: row.id } }); }}
              className="ui-press flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-2 rounded-field border-0 bg-transparent p-0 text-start text-ink">
              <RowText row={row} loading={loading} />
            </button>
            : <RowText row={row} />}
          <Actions actions={row.actions} screen={screen} row={{ list: block.id, id: row.id }} />
        </div>
        {row.text && <p className="rule-t m-0 px-3 py-2 text-ui text-muted wrap-anywhere whitespace-pre-wrap">{row.text}</p>}
        {loading ? <div role="status" aria-label="Loading changes" className="rule-t grid gap-2 p-3"><Bone width="w-4/5" /><Bone /><Bone width="w-3/5" /></div>
          : row.diff !== undefined && <DiffLines file={row.title} text={row.diff} />}
      </li>;
      })}
    </ul>
  </PageGroup>;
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
    <FlatTabs label={block.label} value={text} onChange={change}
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

function Heading({ block, screen }: { block: Of<'heading'>; screen: Screen }) {
  const { back, link } = block;
  if (!back && !link) return <PageHeading title={block.title} description={block.description} />;
  return <div className="flex items-center gap-1">
    {back && <IconButton label="Back" onClick={() => screen.back(back.id)}><ChevronLeftIcon size={16} /></IconButton>}
    <h2 className="m-0 min-w-0 flex-1 text-ui font-semibold wrap-anywhere">{block.title}</h2>
    {link && <IconButton label="Open in browser" onClick={() => screen.open(link)}><GlobeIcon size={16} /></IconButton>}
  </div>;
}

function Text({ block, screen }: { block: Of<'text'>; screen: Screen }) {
  if (block.strong) return <h3 className="m-0 min-w-0 text-base font-semibold wrap-anywhere">{block.text}</h3>;
  if (block.copy) return <div className="flex min-w-0 items-center gap-2">
    <code className="min-w-0 flex-1 text-xs wrap-anywhere">{block.text}</code>
    <CopyButton label="Copy command" onCopy={() => screen.copy(block.text)} />
  </div>;
  if (block.markdown) return <MarkdownReply text={block.text} />;
  const line = <p className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere text-ui">{block.text}</p>;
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
      <span className="flex items-center gap-1 text-xs text-subtle">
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
    case 'loading': return <Loading>{block.text}</Loading>;
    case 'empty': return <EmptyState title={block.title} description={block.description}
      action={block.actions && <Actions actions={block.actions} screen={screen} />} />;
    case 'list': return <List block={block} screen={screen} />;
    case 'field': return <Field block={block} screen={screen} />;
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
