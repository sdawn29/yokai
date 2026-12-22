import { useId, useState } from 'react';
import { turnPatches } from '@yokai/workbench-contract';
import type { ViewAction, ViewBlock } from '@yokai/workbench-contract';
import { Button, Card, Checkbox, CheckboxIndicator, DiffIcon, EmptyState, Loading, Notice, PageGroup, PageHeading,
  SearchField, Segments, Select, StatusLabel, SwitchRow, TextareaField, TextField } from '@yokai/ui';
import { diffLineStyle } from '../../sessions';
import type { Screen } from './view-screen';

type Of<Type extends ViewBlock['type']> = Extract<ViewBlock, { type: Type }>;
const variants = { primary: 'primary', secondary: 'secondary', danger: 'danger' } as const;

function Actions({ actions, screen, row }: { actions?: ViewAction[]; screen: Screen; row?: { list: string; id: string } }) {
  if (!actions?.length) return null;
  return <div className="flex flex-wrap gap-2">
    {actions.map(({ id, label, style }) => <Button key={id} variant={variants[style ?? 'secondary']} disabled={screen.pending}
      onClick={() => screen.act({ action: id, ...(row && { row }) })}>{label}</Button>)}
  </div>;
}

function List({ block, screen }: { block: Of<'list'>; screen: Screen }) {
  const [query, setQuery] = useState('');
  const heading = useId();
  const ticked = screen.ticked[block.id] ?? block.rows.filter((row) => row.selected).map((row) => row.id);
  const wanted = query.trim().toLowerCase();
  const rows = wanted ? block.rows.filter((row) => `${row.title} ${row.meta ?? ''}`.toLowerCase().includes(wanted)) : block.rows;
  return <PageGroup label={block.label} id={heading}>
    {block.searchable && <SearchField page label={`Search ${block.label}`} value={query}
      onChange={(event) => setQuery(event.target.value)} />}
    <ul role="list" className="ui-inset overflow-hidden">
      {rows.map((row) => <li key={row.id} className="ui-row flex-wrap not-first:rule-t">
        {block.selectable && <Checkbox aria-label={`Select ${row.title}`} checked={ticked.includes(row.id)}
          onCheckedChange={(on) => screen.setTicked(block.id,
            on === true ? [...ticked, row.id] : ticked.filter((id) => id !== row.id))}><CheckboxIndicator /></Checkbox>}
        <span className="grid min-w-0 flex-1">
          <span className="text-ui wrap-anywhere">{row.title}</span>
          {row.meta && <span className="text-xs text-subtle wrap-anywhere">{row.meta}</span>}
        </span>
        {row.status && <StatusLabel indicator={row.status.state} tint>{row.status.text}</StatusLabel>}
        <Actions actions={row.actions} screen={screen} row={{ list: block.id, id: row.id }} />
      </li>)}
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
  return <div className="grid min-w-0 justify-items-start gap-1">
    <span className="text-xs font-semibold" aria-hidden="true">{block.label}</span>
    {block.kind === 'select'
      ? <Select variant="filled" label={block.label} value={text} items={options} onValueChange={change} />
      : <Segments label={block.label} value={text} options={options} onChange={change} />}
  </div>;
}

/** Unified diff text. Text that is not a diff is shown as written. */
function Diff({ block }: { block: Of<'diff'> }) {
  const [file] = turnPatches(block.text.startsWith('@@') ? `--- a/file\n+++ b/file\n${block.text}` : block.text) ?? [];
  return <Card icon={<DiffIcon size={16} aria-hidden="true" />} title={<code>{block.file}</code>}
    meta={block.line ? `line ${block.line}` : undefined}>
    <pre tabIndex={0} aria-label={`Changes to ${block.file}`} className="rule-t overflow-x-auto py-2 font-mono text-xs leading-5">
      {file ? file.hunks.flatMap((hunk) => hunk.lines).map((line) => <div key={line.key} className={`w-max min-w-full px-3 ${diffLineStyle[line.sign]}`}>
        {line.sign} {line.text}
      </div>) : <div className="px-3">{block.text}</div>}
    </pre>
  </Card>;
}

function Block({ block, screen }: { block: ViewBlock; screen: Screen }) {
  switch (block.type) {
    case 'text': return <p className="whitespace-pre-wrap break-words text-ui">{block.text}</p>;
    case 'heading': return <PageHeading title={block.title} description={block.description} />;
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
      onClick={() => screen.command(block.commandId)}>{block.label}</Button></div>;
    case 'columns': return <div className="@container">
      <div className="grid items-start gap-3 @[46rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-3"><ViewBlocks blocks={block.main} screen={screen} /></div>
        <div className="grid min-w-0 gap-3"><ViewBlocks blocks={block.side} screen={screen} /></div>
      </div>
    </div>;
  }
}

/** Blocks with an id keep their state when others come and go above them. */
export function ViewBlocks({ blocks, screen }: { blocks: readonly ViewBlock[]; screen: Screen }) {
  return blocks.map((block, index) => <Block key={'id' in block ? block.id : `${block.type}-${index}`} block={block} screen={screen} />);
}
