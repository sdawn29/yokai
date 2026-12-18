import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, FileTypeIcon,
} from '../../src';
import './style.css';

type Line = [sign: ' ' | '+' | '-', number: number, text: string];
type File = { path: string; added: number; removed: number; status?: 'New' | 'Deleted'; lines: Line[] };

const files: File[] = [
  { path: 'apps/desktop/test/sample.test.ts', added: 3, removed: 1, lines: [
    [' ', 11, "test('keeps one record', async () => {"],
    ['-', 12, "  const file = 'shared.db';"],
    ['+', 12, '  const dir = await makeTempDir();'],
    ['+', 13, "  const file = join(dir, 'test.db');"],
    [' ', 14, '  const database = open(file);'],
  ] },
  { path: 'apps/desktop/test/helpers/temp-dir.ts', added: 5, removed: 0, status: 'New', lines: [
    ['+', 1, "import { mkdtemp } from 'node:fs/promises';"],
    ['+', 2, "import { tmpdir } from 'node:os';"],
    ['+', 3, "import { join } from 'node:path';"],
    ['+', 4, ''],
    ['+', 5, "export const makeTempDir = () => mkdtemp(join(tmpdir(), 'yokai-'));"],
  ] },
  { path: 'apps/desktop/test/fixtures/shared-database.ts', added: 0, removed: 2, status: 'Deleted', lines: [
    ['-', 1, "export const shared = 'shared.db';"],
    ['-', 2, 'export const reset = () => rm(shared);'],
  ] },
];

const many: File[] = [...files, ...['storage/workbench-database.ts', 'storage/migrations.ts', 'agents/sessions.ts', 'main/index.ts']
  .map((path, index): File => ({ path: 'apps/desktop/src/' + path, added: 12 - index * 2, removed: index, lines: files[0]!.lines }))];

const name = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const folder = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
const title = (list: File[]) => list.length === 1 ? '1 file changed' : `${list.length} files changed`;

const trigger = 'group ui-focus-inside after:hidden flex w-full min-w-0 items-center gap-2 text-start text-xs text-muted hover:bg-raised';
const action = 'h-6 shrink-0 rounded-control px-2 text-caption font-normal text-subtle hover:bg-raised hover:text-ink';

function Chevron() {
  return <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />;
}

function Counts({ list }: { list: File[] }) {
  return <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{list.reduce((sum, file) => sum + file.added, 0)}</span>{' '}
    <span className="text-danger">−{list.reduce((sum, file) => sum + file.removed, 0)}</span>
  </span>;
}

const fill = { ' ': '', '+': 'bg-positive/10', '-': 'bg-danger/10' };

function Diff({ file }: { file: File }) {
  return <div tabIndex={0} role="region" aria-label={'Changes in ' + file.path} className="max-h-64 overflow-auto bg-inset py-1 font-mono text-xs leading-5 text-ink">
    <div className="w-max min-w-full">{file.lines.map(([sign, number, text]) => <div key={sign + number} className={'flex ' + fill[sign]}>
      <span className="w-8 shrink-0 text-end tabular-nums text-subtle">{number}</span>
      <span className="w-6 shrink-0 text-center text-subtle">{sign.replace('-', '−')}</span>
      <span className="whitespace-pre pe-3">{text}</span>
    </div>)}</div>
  </div>;
}

function Path({ file, split = false }: { file: File; split?: boolean }) {
  if (split) return <span className="flex min-w-0 flex-1 items-baseline gap-2">
    <code className="shrink-0 truncate font-mono text-ink">{name(file.path)}</code>
    <span className="truncate text-subtle">{folder(file.path).slice(0, -1)}</span>
  </span>;
  return <code className="min-w-0 truncate font-mono"><span className="text-subtle">{folder(file.path)}</span><span className="text-ink">{name(file.path)}</span></code>;
}

function Row({ file, split, short, open = false, pad = 'px-3' }: { file: File; split?: boolean; short?: boolean; open?: boolean; pad?: string }) {
  return <Collapsible defaultOpen={open}>
    <CollapsibleTrigger title={file.path} className={trigger + ' h-7.5 ' + pad}>
      <Chevron />
      <FileTypeIcon path={file.path} />
      {short ? <code className="min-w-0 truncate font-mono text-ink">{name(file.path)}</code> : <Path file={file} split={split} />}
      {file.status && <span className="shrink-0 text-subtle">{file.status}</span>}
      <span className="ms-auto shrink-0"><Counts list={[file]} /></span>
    </CollapsibleTrigger>
    <CollapsiblePanel><Diff file={file} /></CollapsiblePanel>
  </Collapsible>;
}

function Heading({ list, children, pad = 'px-3' }: { list: File[]; children?: ReactNode; pad?: string }) {
  return <div className={'flex min-h-9 items-center gap-2 text-xs ' + pad}>
    <span className="font-semibold">{title(list)}</span><Counts list={list} />
    {children && <span className="ms-auto flex items-center gap-1">{children}</span>}
  </div>;
}

const rows = 'm-0 list-none p-0 [&>li+li]:rule-t';

function Current({ list }: { list: File[] }) {
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field bg-panel">
    <div className="rule-b"><Heading list={list} /></div>
    <ul className="m-0 list-none p-1">{list.map((file) => <li key={file.path}><Row file={file} pad="rounded-control px-2" /></li>)}</ul>
  </section>;
}

function Flat({ list }: { list: File[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 4);
  return <section aria-label="Changed files" className="rule-t rule-b min-w-0">
    <div className="rule-b"><Heading list={list} pad="px-0"><Button className={action}>Review</Button></Heading></div>
    <ul className={rows}>{shown.map((file) => <li key={file.path}><Row file={file} split pad="px-0" /></li>)}</ul>
    {list.length > 4 && <div className="rule-t"><Button aria-expanded={all} onClick={() => setAll(!all)} className="h-7.5 w-full justify-start rounded-none px-0 text-xs font-normal text-subtle hover:bg-raised hover:text-ink">
      {all ? 'Show fewer' : `Show ${list.length - 4} more`}</Button></div>}
  </section>;
}

function ByFolder({ list }: { list: File[] }) {
  const folders = [...new Set(list.map((file) => folder(file.path)))];
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field bg-panel">
    <div className="rule-b"><Heading list={list}><Button className={action}>Review</Button></Heading></div>
    {folders.map((path) => <div key={path} className="[&+&]:rule-t">
      <p className="m-0 truncate px-3 pt-1.5 pb-0.5 font-mono text-caption text-subtle">{path}</p>
      <ul className="m-0 list-none p-0">{list.filter((file) => folder(file.path) === path).map((file) => <li key={file.path}><Row file={file} short /></li>)}</ul>
    </div>)}
  </section>;
}

function OneLine({ list }: { list: File[] }) {
  const rest = list.length - 2;
  return <Collapsible className="-mx-2 min-w-0">
    <CollapsibleTrigger className={trigger + ' min-h-control rounded-control px-2 py-1'}>
      <span className="shrink-0 text-ink">{title(list)}</span><Counts list={list} />
      <span className="min-w-0 truncate font-mono text-subtle">{list.slice(0, 2).map((file) => name(file.path)).join(', ')}{rest > 0 && ` +${rest}`}</span>
      <Chevron />
    </CollapsibleTrigger>
    <CollapsiblePanel><ul className={'rule-t rule-b ' + rows}>{list.map((file) => <li key={file.path}><Row file={file} split pad="px-2" /></li>)}</ul></CollapsiblePanel>
  </Collapsible>;
}

function Tabs({ list }: { list: File[] }) {
  const [path, setPath] = useState(list[0]!.path);
  const current = list.find((file) => file.path === path) ?? list[0]!;
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field bg-panel">
    <div className="rule-b"><Heading list={list}><Button className={action}>Open in Changes</Button></Heading></div>
    <div role="group" aria-label="Files" className="rule-b flex min-w-0 gap-1 overflow-x-auto p-1">{list.map((file) =>
      <Button key={file.path} title={file.path} aria-pressed={file === current} onClick={() => setPath(file.path)}
        className={'h-7 shrink-0 gap-1.5 rounded-control px-2 font-mono text-xs font-normal hover:bg-raised ' + (file === current ? 'bg-selected text-ink' : 'text-muted')}>
        <FileTypeIcon path={file.path} />{name(file.path)}
      </Button>)}</div>
    <p className="m-0 flex gap-2 px-3 py-1 text-xs text-subtle">
      <span className="min-w-0 truncate">{current.path}</span>
      <span className="ms-auto flex shrink-0 gap-2">{current.status}<Counts list={[current]} /></span>
    </p>
    <Diff file={current} />
  </section>;
}

const options = [
  { key: 'Now', name: 'Current card', note: 'What ships today, for comparison', Body: Current },
  { key: 'A', name: 'Flat list', note: 'Rules instead of a box, file name before folder, long lists fold', Body: Flat },
  { key: 'B', name: 'Grouped by folder', note: 'Each folder is named once', Body: ByFolder },
  { key: 'C', name: 'One line', note: 'Closed by default, like the tool call header', Body: OneLine },
  { key: 'D', name: 'File tabs', note: 'A diff is already showing; pick another file above it', Body: Tabs },
];

const cases = [
  { label: 'Three files', list: files },
  { label: 'One file', list: files.slice(0, 1) },
  { label: 'Seven files', list: many },
];

function Mock() {
  const [active, setActive] = useState(0);
  return <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-10 px-4 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">Changed files card</h1>
      <p className="m-0 text-ui text-muted">The card under a finished reply. Rows open to their diff. Review and Open in Changes are proposed and do nothing here.</p>
      <div role="group" aria-label="Sample" className="flex gap-1">{cases.map(({ label }, index) =>
        <Button key={label} aria-pressed={index === active} onClick={() => setActive(index)}
          className={'h-7 rounded-control px-2 text-xs ' + (index === active ? 'bg-selected text-ink' : 'text-subtle hover:bg-raised')}>{label}</Button>)}</div>
    </header>
    {options.map(({ key, name: label, note, Body }) => <section key={key} aria-label={label} className="grid min-w-0 gap-3">
      <h2 className="rule-b m-0 pb-2 text-ui font-semibold">{key}. {label} <span className="font-normal text-subtle">· {note}</span></h2>
      <p className="m-0 text-ui">The test shared one database file between runs. Each test now gets its own directory, and both pass.</p>
      <Body key={active} list={cases[active]!.list} />
    </section>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
