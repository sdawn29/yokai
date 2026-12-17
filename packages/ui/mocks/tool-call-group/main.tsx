import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, FileTextIcon, SearchIcon,
  StatusLabel, TerminalIcon,
} from '../../src';
import './style.css';

type Kind = 'read' | 'search' | 'edit' | 'run';
type Call = { kind: Kind; target: string; detail: ReactNode; status?: 'running' | 'failed'; added?: number; removed?: number };

const icons = { read: FileTextIcon, search: SearchIcon, edit: ComposeIcon, run: TerminalIcon };
const verbs = { read: ['Reading', 'Read'], search: ['Searching', 'Searched'], edit: ['Editing', 'Edited'], run: ['Running', 'Ran'] };
const test = 'pnpm --filter @yokai/desktop test';

function Output({ children }: { children: ReactNode }) {
  return <pre className="m-0 max-h-48 overflow-auto bg-inset px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-muted">{children}</pre>;
}

const calls: Call[] = [
  { kind: 'search', target: 'shared.db', detail: <Output>apps/desktop/test/sample.test.ts:11{'\n'}apps/desktop/src/storage/workbench-database.ts:4</Output> },
  { kind: 'read', target: 'sample.test.ts', detail: <Output>apps/desktop/test/sample.test.ts</Output> },
  { kind: 'read', target: 'workbench-database.ts', detail: <Output>apps/desktop/src/storage/workbench-database.ts</Output> },
  { kind: 'run', target: test, status: 'failed', detail: <Output><span className="text-danger">✖ keeps one record</span>{'\n'}  expected 1 record, found 2</Output> },
  { kind: 'edit', target: 'sample.test.ts', added: 2, removed: 1, detail: <Output><span className="text-danger">− const file = 'shared.db';</span>{'\n'}<span className="text-positive">+ const dir = await makeTempDir();{'\n'}+ const file = join(dir, 'test.db');</span></Output> },
  { kind: 'run', target: test, detail: <Output>2 passed</Output> },
];

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function summarize(list: Call[]) {
  const of = (kind: Kind) => list.filter((call) => call.kind === kind);
  const files = (kind: Kind) => new Set(of(kind).map((call) => call.target)).size;
  const text = [
    of('search').length && (of('search').length === 1 ? 'searched once' : `searched ${of('search').length} times`),
    files('read') && `read ${plural(files('read'), 'file')}`,
    files('edit') && `edited ${plural(files('edit'), 'file')}`,
    of('run').length && `ran ${plural(of('run').length, 'command')}`,
  ].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Counts({ added, removed }: { added: number; removed: number }) {
  if (!added && !removed) return null;
  return <span className="shrink-0 tabular-nums"><span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span></span>;
}

function Chevron() {
  return <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />;
}

const trigger = 'group ui-focus-inside after:hidden flex w-full min-w-0 items-center gap-2 text-start text-xs text-muted hover:bg-raised';

function Target({ call }: { call: Call }) {
  return <>
    <span className={'shrink-0 ' + (call.status === 'running' ? 'shimmer' : 'text-ink')}>{verbs[call.kind][call.status === 'running' ? 0 : 1]}</span>
    <code className="min-w-0 truncate font-mono" title={call.target}>{call.target}</code>
  </>;
}

function Row({ call }: { call: Call }) {
  const Icon = icons[call.kind];
  return <Collapsible>
    <CollapsibleTrigger className={trigger + ' h-7.5 px-2'}>
      <Icon size={14} className={'shrink-0 ' + (call.status === 'failed' ? 'text-danger' : 'text-subtle')} />
      <Target call={call} />
      <span className="ms-auto flex shrink-0 items-center gap-2">
        <Counts added={call.added ?? 0} removed={call.removed ?? 0} />
        {call.status === 'failed' && <StatusLabel indicator="failed">Failed</StatusLabel>}
        <Chevron />
      </span>
    </CollapsibleTrigger>
    <CollapsiblePanel>{call.detail}</CollapsiblePanel>
  </Collapsible>;
}

/** One header for every call in the turn. Closed, it is the only line the work takes. */
function ToolCalls({ list, running = false, defaultOpen = false }: { list: Call[]; running?: boolean; defaultOpen?: boolean }) {
  const current = running ? list.at(-1) : undefined;
  const failed = list.filter((call) => call.status === 'failed').length;
  const total = (key: 'added' | 'removed') => list.reduce((sum, call) => sum + (call[key] ?? 0), 0);
  return <Collapsible defaultOpen={defaultOpen} className="-mx-2 min-w-0">
    <CollapsibleTrigger className={trigger + ' min-h-control rounded-control px-2 py-1'}>
      {current ? <><Target call={current} /><span className="shrink-0 text-subtle">{plural(list.length, 'call')}</span></>
        : <span className="min-w-0 truncate">{summarize(list)}</span>}
      {!current && <Counts added={total('added')} removed={total('removed')} />}
      {failed > 0 && <StatusLabel indicator="failed">{failed} failed</StatusLabel>}
      <Chevron />
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <ol className="m-0 list-none p-0 [&>li+li]:rule-t rule-t rule-b">
        {list.map((call, index) => <li key={index}><Row call={call} /></li>)}
      </ol>
    </CollapsiblePanel>
  </Collapsible>;
}

function Live() {
  const [step, setStep] = useState(1);
  const done = step > calls.length;
  useEffect(() => {
    if (done) return;
    const timer = setTimeout(() => setStep(step + 1), 1400);
    return () => clearTimeout(timer);
  }, [step, done]);
  const list = calls.slice(0, step).map((call, index): Call =>
    !done && index === step - 1 ? { ...call, status: 'running', added: 0, removed: 0 } : call);
  return <div className="grid gap-2">
    <ToolCalls list={list} running={!done} />
    {done ? <Reply /> : null}
    <Button onClick={() => setStep(1)} className="w-fit px-2 text-xs text-subtle">Replay</Button>
  </div>;
}

function Reply() {
  return <p className="m-0 text-ui">The test shared one database file between runs. Each test now gets its own directory, and both pass.</p>;
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return <section aria-label={title} className="grid min-w-0 gap-3">
    <h2 className="rule-b m-0 pb-2 text-ui font-semibold">{title} <span className="font-normal text-subtle">· {note}</span></h2>
    <div className="ml-auto max-w-[80%] rounded-surface bg-raised px-3 py-2 text-ui">Fix the flaky test</div>
    {children}
  </section>;
}

function Mock() {
  return <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-10 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Grouped tool calls</h1>
      <p className="m-0 text-ui text-muted">Every call in a turn sits under one header. Open it to see each call, then open a call for its output.</p>
    </header>
    <Section title="Running" note="The header names the current call and counts calls so far"><Live /></Section>
    <Section title="Finished" note="Closed by default, with a summary of the whole turn"><div className="grid gap-3"><ToolCalls list={calls} /><Reply /></div></Section>
    <Section title="Expanded" note="All calls in order, no nested groups"><div className="grid gap-3"><ToolCalls list={calls} defaultOpen /><Reply /></div></Section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
