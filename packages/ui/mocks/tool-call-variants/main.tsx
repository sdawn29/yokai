import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, FileTextIcon, SearchIcon,
  StatusLabel, TerminalIcon,
} from '../../src';
import './style.css';

type Kind = 'search' | 'read' | 'edit' | 'run';
type Call = { kind: Kind; target: string; output: string; time: string; failed?: boolean; added?: number; removed?: number };

const icons = { search: SearchIcon, read: FileTextIcon, edit: ComposeIcon, run: TerminalIcon };
const verbs = { search: 'Searched', read: 'Read', edit: 'Edited', run: 'Ran' };
const test = 'pnpm --filter @yokai/desktop test';
const summary = 'Searched once, read 2 files, edited 1 file, ran 2 commands';

const calls: Call[] = [
  { kind: 'search', target: 'shared.db', time: '0.2s', output: 'apps/desktop/test/sample.test.ts:11\napps/desktop/src/storage/workbench-database.ts:4' },
  { kind: 'read', target: 'sample.test.ts', time: '0.1s', output: 'apps/desktop/test/sample.test.ts' },
  { kind: 'read', target: 'workbench-database.ts', time: '0.1s', output: 'apps/desktop/src/storage/workbench-database.ts' },
  { kind: 'run', target: test, time: '12s', failed: true, output: '✖ keeps one record\n  expected 1 record, found 2' },
  { kind: 'edit', target: 'sample.test.ts', time: '0.4s', added: 2, removed: 1, output: "- const file = 'shared.db';\n+ const dir = await makeTempDir();\n+ const file = join(dir, 'test.db');" },
  { kind: 'run', target: test, time: '11s', output: '2 passed' },
];

const trigger = 'group ui-focus-inside after:hidden flex w-full min-w-0 items-center gap-2 text-start text-xs text-muted hover:bg-raised';

function Chevron() {
  return <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />;
}

function Counts() {
  return <span className="shrink-0 tabular-nums"><span className="text-positive">+2</span> <span className="text-danger">−1</span></span>;
}

function Failed() {
  return <span className="shrink-0"><StatusLabel indicator="failed">1 failed</StatusLabel></span>;
}

function Output({ call }: { call: Call }) {
  return <pre tabIndex={0} aria-label="Output" className="m-0 max-h-48 overflow-auto bg-inset px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere text-muted">{call.output}</pre>;
}

function Label({ call, verb = true }: { call: Call; verb?: boolean }) {
  return <>
    {verb && <span className="shrink-0 text-ink">{verbs[call.kind]}</span>}
    <code className="min-w-0 truncate font-mono" title={call.target}>{call.target}</code>
  </>;
}

function Row({ call, verb = true, icon = true }: { call: Call; verb?: boolean; icon?: boolean }) {
  const Icon = icons[call.kind];
  return <Collapsible>
    <CollapsibleTrigger className={trigger + ' h-7.5 px-2'}>
      {icon && <Icon size={14} className={'shrink-0 ' + (call.failed ? 'text-danger' : 'text-subtle')} />}
      <Label call={call} verb={verb} />
      <span className="ms-auto flex shrink-0 items-center gap-2">
        {call.added !== undefined && <Counts />}
        {call.failed && <StatusLabel indicator="failed">Failed</StatusLabel>}
        <Chevron />
      </span>
    </CollapsibleTrigger>
    <CollapsiblePanel><Output call={call} /></CollapsiblePanel>
  </Collapsible>;
}

function Group({ header, children, height = 'min-h-control' }: { header: ReactNode; children: ReactNode; height?: string }) {
  return <Collapsible defaultOpen className="-mx-2 min-w-0">
    <CollapsibleTrigger className={trigger + ' rounded-control px-2 py-1 ' + height}>{header}</CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

const list = 'rule-t rule-b m-0 list-none p-0 [&>li+li]:rule-t';

function IconCounts() {
  return <Group header={<>
    {(['search', 'read', 'edit', 'run'] as const).map((kind) => {
      const Icon = icons[kind];
      const count = calls.filter((call) => call.kind === kind).length;
      return <span key={kind} className="flex shrink-0 items-center gap-1 pe-2 tabular-nums" title={verbs[kind] + ' ' + count}>
        <Icon size={14} className="text-subtle" />{count}<span className="sr-only"> {verbs[kind]}</span>
      </span>;
    })}
    <Counts /><Failed /><Chevron /><span className="ms-auto shrink-0 tabular-nums text-subtle">24s</span>
  </>}>
    <ol className={list}>{calls.map((call, index) => <li key={index}><Row call={call} /></li>)}</ol>
  </Group>;
}

function ResultFirst() {
  return <Group height="min-h-11" header={<>
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="flex min-w-0 items-center gap-2 text-ink"><span className="truncate">Changed sample.test.ts</span><Counts /></span>
      <span className="truncate text-subtle">Tests passed on the second run · 6 calls in 24s</span>
    </span>
    <Chevron />
  </>}>
    <ol className={list}>{calls.map((call, index) => <li key={index}><Row call={call} /></li>)}</ol>
  </Group>;
}

function ByKind() {
  const sections = [
    { title: 'Changed', kinds: ['edit'] },
    { title: 'Commands', kinds: ['run'] },
    { title: 'Explored', kinds: ['search', 'read'] },
  ];
  return <Group header={<><span className="min-w-0 truncate">{summary}</span><Failed /><Chevron /></>}>
    <div className="rule-b">{sections.map(({ title, kinds }) => <section key={title} aria-label={title} className="rule-t grid grid-cols-[minmax(0,1fr)] sm:grid-cols-[6rem_minmax(0,1fr)]">
      <h3 className="m-0 px-2 py-1.5 text-xs font-normal text-subtle">{title}</h3>
      <ul className="m-0 min-w-0 list-none p-0">{calls.filter((call) => kinds.includes(call.kind)).map((call, index) =>
        <li key={index}><Row call={call} verb={title === 'Explored'} icon={false} /></li>)}</ul>
    </section>)}</div>
  </Group>;
}

function ListDetail() {
  const [selected, setSelected] = useState(3);
  const current = calls[selected]!;
  return <Group header={<><span className="min-w-0 truncate">{summary}</span><Failed /><Chevron /></>}>
    <div className="rule-t rule-b grid grid-cols-[minmax(0,1fr)] sm:grid-cols-[14rem_minmax(0,1fr)]">
      <ol className="m-0 min-w-0 list-none p-0 [&>li+li]:rule-t">{calls.map((call, index) => {
        const Icon = icons[call.kind];
        return <li key={index}><Button aria-pressed={index === selected} onClick={() => setSelected(index)}
          className={'flex h-7.5 w-full min-w-0 justify-start gap-2 rounded-none px-2 text-xs font-normal text-muted hover:bg-raised ' + (index === selected ? 'bg-selected text-ink' : '')}>
          <Icon size={14} className={'shrink-0 ' + (call.failed ? 'text-danger' : 'text-subtle')} />
          <Label call={call} />
          {call.failed && <span className="sr-only">Failed</span>}
        </Button></li>;
      })}</ol>
      <div className="min-w-0 bg-inset">
        <p className="rule-b m-0 flex gap-2 px-3 py-1.5 text-xs text-subtle"><span className="min-w-0 truncate">{current.target}</span><span className="ms-auto shrink-0">{current.time}</span></p>
        <Output call={current} />
      </div>
    </div>
  </Group>;
}

const options = [
  { key: 'A', name: 'Icon counts', note: 'The header is a count per kind, short at any width', Body: IconCounts },
  { key: 'B', name: 'Result first', note: 'Two lines: what changed, then how it went', Body: ResultFirst },
  { key: 'C', name: 'Sorted by kind', note: 'Expanded, edits come first and exploring last. Order of work is lost', Body: ByKind },
  { key: 'D', name: 'List and output', note: 'Pick a call on the left, read it on the right. Rows never push each other down', Body: ListDetail },
];

function Mock() {
  return <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-10 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Tool call variants</h1>
      <p className="m-0 text-ui text-muted">Four other takes on the single header, all on the same turn. Each is shown open; press the header to close it.</p>
    </header>
    {options.map(({ key, name, note, Body }) => <section key={key} aria-label={name} className="grid min-w-0 gap-3">
      <h2 className="rule-b m-0 pb-2 text-ui font-semibold">{key}. {name} <span className="font-normal text-subtle">· {note}</span></h2>
      <Body />
      <p className="m-0 text-ui">The test shared one database file between runs. Each test now gets its own directory, and both pass.</p>
    </section>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
