import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownIcon, ArrowUpIcon, Button, CheckIcon, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger,
  ComposeIcon, FileCodeIcon, FileTextIcon, SegmentedControl, SegmentedControlItem, StatusLabel, TerminalIcon,
} from '../../src';
import today from './today.png';
import './style.css';

type Line = { sign: ' ' | '+' | '-'; old?: number; next?: number; text: string } | { fold: number };

const lines: Line[] = [
  { fold: 8 },
  { sign: ' ', old: 9, next: 9, text: "import { open } from './storage';" },
  { sign: ' ', old: 10, next: 10, text: '' },
  { sign: '-', old: 11, text: "const file = 'shared.db';" },
  { sign: '+', next: 11, text: 'const dir = await makeTempDir();' },
  { sign: '+', next: 12, text: "const file = join(dir, 'test.db');" },
  { sign: ' ', old: 12, next: 13, text: '' },
  { sign: ' ', old: 13, next: 14, text: "test('keeps one record', async () => {" },
  { fold: 23 },
];
const command = 'pnpm --filter @yokai/desktop test -- --test-name-pattern="sample"';

const tint = { ' ': '', '+': 'bg-positive/10', '-': 'bg-danger/10' };
const signTone = { ' ': 'text-subtle', '+': 'text-positive', '-': 'text-danger' };

function Counts() {
  return <span className="shrink-0 font-mono text-xs tabular-nums"><span className="text-positive">+2</span> <span className="text-danger">−1</span></span>;
}

function Fold({ count }: { count: number }) {
  return <Button className="flex h-6 w-full justify-start gap-3 rounded-none px-3 text-caption text-subtle hover:bg-raised hover:text-ink">
    <span aria-hidden="true">⋯</span>{count} unchanged lines
  </Button>;
}

function Code({ line, number }: { line: Exclude<Line, { fold: number }>; number?: number }) {
  return <div className={'grid grid-cols-[2.75rem_1.25rem_minmax(0,1fr)] ' + tint[line.sign]}>
    <span className={'pe-2 text-end tabular-nums ' + signTone[line.sign]}>{number}</span>
    <span className={signTone[line.sign]}>{line.sign === '-' ? '−' : line.sign.trim()}</span>
    <code className="pe-3 whitespace-pre-wrap wrap-anywhere text-ink">{line.text || ' '}</code>
  </div>;
}

function Diff({ header = true }: { header?: boolean }) {
  const [view, setView] = useState('unified');
  const code = lines.filter((line): line is Exclude<Line, { fold: number }> => !('fold' in line));
  return <div className="min-w-0 overflow-hidden rounded-field bg-inset">
    {header && <div className="rule-b flex min-h-9 items-center gap-2 px-3 text-xs">
      <FileCodeIcon size={14} className="shrink-0 text-subtle" />
      <Button className="min-w-0 truncate font-mono text-ink hover:underline">sample.test.ts</Button>
      <span className="truncate text-subtle">apps/desktop/test</span>
      <span className="ms-auto flex shrink-0 items-center gap-0.5 text-muted">
        <Button aria-label="Previous change" className="size-6 justify-center rounded-md p-0 hover:bg-raised"><ArrowUpIcon size={13} /></Button>
        <Button aria-label="Next change" className="size-6 justify-center rounded-md p-0 hover:bg-raised"><ArrowDownIcon size={13} /></Button>
      </span>
      <SegmentedControl aria-label="Diff view" value={view} onValueChange={(value) => setView(String(value))} className="inline-flex shrink-0 gap-0.5">
        {['unified', 'split'].map((value) => <SegmentedControlItem key={value} value={value}
          className="ui-control h-6 rounded-md px-2 text-caption text-subtle capitalize hover:text-ink aria-checked:bg-selected aria-checked:text-ink">{value}</SegmentedControlItem>)}
      </SegmentedControl>
    </div>}
    <div className="py-1 font-mono text-xs leading-5">
      {view === 'unified' ? lines.map((line, index) => 'fold' in line ? <Fold key={index} count={line.fold} />
        : <Code key={index} line={line} number={line.next ?? line.old} />)
        : <><Fold count={8} /><div className="grid grid-cols-2">
          <div className="rule-e min-w-0 border-0 border-e border-solid border-line">{code.filter((line) => line.sign !== '+').map((line, index) => <Code key={index} line={line} number={line.old} />)}</div>
          <div className="min-w-0">{code.filter((line) => line.sign !== '-').map((line, index) => <Code key={index} line={line} number={line.next} />)}</div>
        </div><Fold count={23} /></>}
    </div>
  </div>;
}

function Terminal({ failed = false }: { failed?: boolean }) {
  return <div className="min-w-0 overflow-hidden rounded-field bg-inset font-mono text-xs leading-5">
    <div className="flex items-start gap-2 px-3 py-2">
      <span aria-hidden="true" className="text-subtle">$</span>
      <code className="min-w-0 flex-1 wrap-anywhere text-ink">{command}</code>
      <Button className="shrink-0 rounded-md px-1.5 font-sans text-caption text-subtle hover:bg-raised hover:text-ink">Copy</Button>
    </div>
    <pre className="rule-t m-0 overflow-auto px-3 py-2 text-muted">{failed
      ? <>running 2 tests{'\n'}<span className="text-danger">✖ keeps one record</span>{'\n'}  expected 1 record, found 2</>
      : 'running 2 tests\n2 passed'}</pre>
  </div>;
}

const kinds = { read: FileTextIcon, edit: ComposeIcon, run: TerminalIcon };
type Call = { kind: keyof typeof kinds; verb: string; target: string; failed?: boolean; edit?: boolean; detail: ReactNode; open?: boolean };

const calls: (Call | { thought: string })[] = [
  { thought: 'It only fails on a second run, so something must survive between tests.' },
  { kind: 'read', verb: 'Read', target: 'sample.test.ts', detail: <p className="m-0 px-2 font-mono text-xs text-muted">apps/desktop/test/sample.test.ts:12</p> },
  { kind: 'run', verb: 'Ran', target: command, failed: true, detail: <Terminal failed /> },
  { thought: 'Both tests open the same file. A temporary directory for each removes the shared state.' },
  { kind: 'edit', verb: 'Edited', target: 'sample.test.ts', edit: true, open: true, detail: <Diff /> },
  { kind: 'run', verb: 'Ran', target: command, detail: <Terminal /> },
];

function Row({ call, inList = false }: { call: Call; inList?: boolean }) {
  const Icon = kinds[call.kind];
  return <Collapsible defaultOpen={call.open} className="min-w-0">
    <CollapsibleTrigger className={'group ui-focus-inside flex h-7.5 w-full min-w-0 items-center gap-2 text-start text-xs text-muted hover:bg-raised data-panel-open:bg-panel aria-expanded:bg-panel '
      + (inList ? 'px-3' : 'rounded-control px-2')}>
      <Icon size={14} className={'shrink-0 ' + (call.failed ? 'text-danger' : 'text-subtle')} />
      <span className="shrink-0 text-ink">{call.verb}</span>
      <code className="min-w-0 flex-1 truncate font-mono">{call.target}</code>
      {call.edit && <Counts />}
      {call.failed && <StatusLabel indicator="failed">Failed</StatusLabel>}
      <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />
    </CollapsibleTrigger>
    <CollapsiblePanel><div className={inList ? 'px-3 py-2' : 'py-1 ps-7.5'}>{call.detail}</div></CollapsiblePanel>
  </Collapsible>;
}

function Summary() {
  return <p className="m-0 flex flex-wrap items-center gap-x-2 text-xs text-subtle"><span className="text-ink">Worked for 48s</span>Read 1 file, edited 1, ran 2 commands</p>;
}

function Reply() {
  return <p className="m-0 text-ui">The test shared one database file between runs. Each test now gets its own directory, and both pass.</p>;
}

/** A: the rows the design system describes. Nothing is said about a call that simply worked. */
function Quiet() {
  return <div className="grid gap-3"><Summary />
    <div className="grid gap-0.5">{calls.map((item, index) => 'thought' in item
      ? <p key={index} className="m-0 px-2 py-1 text-ui text-muted">{item.thought}</p>
      : <Row key={index} call={item} />)}</div>
    <Reply /></div>;
}

/** B: one hairline group, so the work reads as a single block apart from the reply. */
function Grouped() {
  return <div className="grid gap-3">
    <div className="overflow-hidden rounded-field border border-solid border-line">
      <div className="rule-b flex min-h-9 items-center px-3"><Summary /></div>
      {calls.map((item, index) => <div key={index} className={index ? 'rule-t' : undefined}>{'thought' in item
        ? <p className="m-0 px-3 py-2 text-xs leading-5 text-muted">{item.thought}</p>
        : <Row call={item} inList />}</div>)}
    </div>
    <Reply /></div>;
}

/** C: the steps fold away and the changed files stay in view. */
function ChangesFirst() {
  return <div className="grid gap-3">
    <Collapsible>
      <CollapsibleTrigger className="group ui-focus-inside -ms-2 flex min-h-control items-center gap-2 rounded-control px-2 text-xs hover:bg-raised">
        <span className="text-ink">Worked for 48s</span><span className="text-subtle">6 steps</span>
        <StatusLabel indicator="on">Tests pass</StatusLabel>
        <ChevronRightIcon size={12} className="text-subtle group-aria-expanded:rotate-90" />
      </CollapsibleTrigger>
      <CollapsiblePanel><div className="grid gap-0.5 pt-1">{calls.map((item, index) => 'thought' in item
        ? <p key={index} className="m-0 px-2 py-1 text-ui text-muted">{item.thought}</p>
        : <Row key={index} call={{ ...item, open: false }} />)}</div></CollapsiblePanel>
    </Collapsible>
    <Reply />
    <section className="grid gap-1.5" aria-label="Changed files">
      <h4 className="m-0 flex items-center gap-2 text-caption font-semibold text-subtle"><CheckIcon size={12} />1 file changed<span className="ms-auto"><Counts /></span></h4>
      <Diff />
    </section>
  </div>;
}

const options = [
  { key: 'A', name: 'Quiet rows', note: 'One 30px row per call. Status appears only when something needs saying.', Body: Quiet },
  { key: 'B', name: 'Grouped block', note: 'All the work sits in one hairline list, clearly apart from the reply.', Body: Grouped },
  { key: 'C', name: 'Changes first', note: 'Steps fold into one line; the diff you would review stays open under the reply.', Body: ChangesFirst },
];

function Mock() {
  return <main className="mx-auto grid max-w-2xl gap-10 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Tool calls and diffs</h1>
      <p className="m-0 text-ui text-muted">All three share the new diff and terminal blocks: flat, no table headings, one line-number column. Rows open and the diff switches to split.</p>
    </header>
    {options.map(({ key, name, note, Body }) => <section key={key} id={key} aria-label={name} className="grid gap-3">
      <h2 className="rule-b m-0 pb-2 text-ui font-semibold">{key}. {name} <span className="font-normal text-subtle">· {note}</span></h2>
      <div className="ml-auto max-w-[80%] rounded-surface bg-raised px-3 py-2 text-ui">Fix the flaky test</div>
      <Body />
    </section>)}
    <section aria-label="Today" className="grid gap-2">
      <h2 className="rule-b m-0 pb-2 text-ui font-semibold">Today, for comparison</h2>
      <img src={today} alt="The current tool calls and diff view" className="w-full rounded-field" />
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
