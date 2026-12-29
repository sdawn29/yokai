// subagents: the Subagents tab. A is a list with the subagent's log beside it, or in its place when narrow. B opens each one where it stands.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRightIcon, Card, ChevronLeftIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, CopyButton, EmptyState, IconButton, Notice, PlainButton, Segments, Spinner, StatusLabel,
  StopIcon, SubagentsIcon, TerminalIcon,
} from '../../src';
import { Chevron, Group, Row } from '../tool-context/rows';
import { byPhase, headline, verb } from '../tool-context/words';
import type { Call } from '../tool-context/calls';
import { workFor } from './work';
import type { State, Work } from './work';
import './style.css';

const designs = [{ value: 'a', label: 'A · List and log' }, { value: 'b', label: 'B · In place' }, { value: 'today', label: 'Today' }] as const;
const states = [{ value: 'several', label: 'With steps' }, { value: 'plain', label: 'Without steps' }, { value: 'long', label: 'Long and many' }, { value: 'empty', label: 'Empty' }] as const;
const widths = [{ value: 'pane', label: 'Pane' }, { value: 'wide', label: 'Wide' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type Actions = { stop(id: string): void };

const words = { running: 'Running', completed: 'Completed', failed: 'Failed', stopped: 'Stopped' };
const callsOf = (item: Work) => item.parts?.flatMap((part) => 'calls' in part ? part.calls : []) ?? [];
const lastLine = (text?: string) => text?.trim().split('\n').at(-1);
const copy = () => Promise.resolve();

/** What it is doing now, or how it ended, in one line. */
function now(item: Work) {
  const current = callsOf(item).findLast(({ status }) => status === 'in_progress');
  if (item.status === 'running') return current ? `${verb(current)} ${current.say.subject}` : item.kind === 'shell' ? lastLine(item.output) ?? 'No output yet' : item.progress ?? 'Working';
  if (item.status === 'stopped') return 'Stopped';
  return item.kind === 'shell' ? lastLine(item.output) : item.output?.split('\n')[0];
}

/** Running turns; a failure is red. Anything else is only its kind. */
function Mark({ item }: { item: Work }) {
  if (item.status === 'running') return <span className="grid size-4 shrink-0 place-items-center text-info"><Spinner /></span>;
  const Icon = item.kind === 'shell' ? TerminalIcon : SubagentsIcon;
  return <Icon size={16} className={`shrink-0 ${item.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />;
}

const Stop = ({ item, stop }: { item: Work } & Actions) => item.canStop && item.status === 'running' && <IconButton danger label={`Stop ${item.name}`} onClick={() => stop(item.id)}><StopIcon size={16} /></IconButton>;
const Name = ({ item }: { item: Work }) => <span title={item.name} className={`min-w-0 truncate text-ink ${item.kind === 'shell' ? 'font-mono' : ''}`}>{item.name}</span>;
const Now = ({ item }: { item: Work }) => <span title={now(item)} className={`min-w-0 truncate ${item.status === 'failed' ? 'text-danger' : 'text-subtle'} ${item.kind === 'shell' ? 'font-mono' : ''}`}>
  <span className="sr-only">{words[item.status]}: </span>{now(item)}</span>;

const Calls = ({ calls }: { calls: Call[] }) => <ol className="-mx-2">{byPhase(calls).map((group) => <li key={group[0]!.id} className="min-w-0">{group.length > 1 ? <Group calls={group} /> : <Row call={group[0]!} />}</li>)}</ol>;
const Said = ({ text }: { text: string }) => <div className="grid gap-3 text-ui wrap-anywhere">{text.split('\n\n').map((part) => <p key={part}>{part}</p>)}</div>;
const Output = ({ text }: { text: string }) => <pre tabIndex={0} aria-label="Output" className="max-h-80 overflow-auto rounded-field bg-ink/3 px-3 py-2 font-mono text-xs leading-5.5 whitespace-pre-wrap wrap-anywhere text-muted">{text}</pre>;

/** Everything the agent reported, in order. What it did not report is left out without a word. */
function Log({ item, task = true }: { item: Work; task?: boolean }) {
  const said = item.parts?.some((part) => 'said' in part && part.said === item.output);
  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
    {task && item.task && <p className="ms-auto max-w-[80%] rounded-panel bg-raised px-3 py-2 text-ui wrap-anywhere">{item.task}</p>}
    {item.parts?.map((part, index) => 'said' in part ? <Said key={index} text={part.said} /> : <Calls key={index} calls={part.calls} />)}
    {item.status === 'failed' && item.output ? <Notice role="status" title="The subagent failed">{item.output}</Notice>
      : item.kind === 'shell' ? <Output text={item.output ?? 'No output yet'} /> : item.output && !said && <Said text={item.output} />}
    {!item.parts?.length && item.status === 'running' && item.progress && <p className="text-xs text-muted">{item.progress}</p>}
    {item.status === 'stopped' && !item.output && <p className="text-xs text-subtle">Stopped before it reported anything.</p>}
  </div>;
}

function Sections({ work, children }: { work: Work[]; children(item: Work): ReactNode }) {
  return <>{([['Running', true], ['Done', false]] as const).map(([title, running]) => {
    const own = work.filter(({ status }) => (status === 'running') === running);
    return own.length > 0 && <section key={title} aria-label={title}>
      <h3 className="flex h-7 items-center gap-2 px-3 text-xs font-semibold text-subtle">{title}<span className="font-medium tabular-nums">{own.length}</span></h3>
      <ul className="[&>li+li]:rule-t">{own.map((item) => <li key={item.id} className="min-w-0">{children(item)}</li>)}</ul>
    </section>;
  })}</>;
}

function ListAndLog({ work, stop }: { work: Work[] } & Actions) {
  const [chosen, setChosen] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const item = work.find(({ id }) => id === chosen) ?? work[0]!;
  const open = Boolean(chosen);
  const back = () => { setChosen(undefined); requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>(`[data-id="${item.id}"]`)?.focus()); };
  return <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] @2xl:grid-cols-[16rem_minmax(0,1fr)]">
    <div ref={list} data-open={open} className="min-h-0 overflow-y-auto data-[open=true]:hidden @2xl:border-e @2xl:border-line @2xl:data-[open=true]:block">
      <Sections work={work}>{(entry) => <div data-current={entry === item} className="flex min-w-0 items-center pe-2 hover:bg-raised @2xl:data-[current=true]:bg-selected">
        <PlainButton data-id={entry.id} aria-current={entry === item || undefined} onClick={() => setChosen(entry.id)} className="flex min-w-0 flex-1 items-start gap-2 py-2 ps-3 pe-2 text-start text-xs">
          <span className="grid h-5 place-items-center"><Mark item={entry} /></span>
          <span className="grid min-w-0 flex-1 leading-5"><Name item={entry} /><Now item={entry} /></span>
        </PlainButton>
        <Stop item={entry} stop={stop} />
      </div>}</Sections>
    </div>
    <section aria-label={item.name} data-open={open} onKeyDown={(event) => { if (event.key === 'Escape' && open) back(); }}
      className="hidden min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] data-[open=true]:grid @2xl:grid">
      <header className="rule-b flex h-10 min-w-0 items-center gap-2 px-3 text-xs">
        <span className="-ms-1.5 @2xl:hidden"><IconButton label="Back to subagents" onClick={back}><ChevronLeftIcon size={16} /></IconButton></span>
        <Mark item={item} /><h2 className="flex min-w-0 font-semibold"><Name item={item} /></h2>
        {item.owner && <span className="min-w-0 shrink-[8] truncate text-subtle">by {item.owner}</span>}
        <span className="ms-auto flex shrink-0 items-center gap-1"><Stop item={item} stop={stop} />{item.output && item.status !== 'running' && <CopyButton label="Copy result" onCopy={copy} />}</span>
      </header>
      <div className="min-h-0 overflow-y-auto p-3"><Log key={item.id} item={item} /></div>
    </section>
  </div>;
}

function InPlace({ work, stop }: { work: Work[] } & Actions) {
  return <div className="h-full overflow-y-auto"><Sections work={work}>{(item) => <Collapsible defaultOpen={item.id === work[0]!.id} className="min-w-0">
    <div className="flex min-w-0 items-center pe-2 hover:bg-raised">
      <CollapsibleTrigger className="group flex min-h-9 min-w-0 flex-1 items-center gap-2 px-3 text-start text-xs after:hidden">
        <Mark item={item} /><Name item={item} /><span className="flex min-w-0 shrink-[3]"><Now item={item} /></span><Chevron />
      </CollapsibleTrigger><Stop item={item} stop={stop} />
      {item.output && item.status !== 'running' && <CopyButton label={`Copy result of ${item.name}`} onCopy={copy} />}
    </div>
    <CollapsiblePanel><div className="ps-9 pe-3 pt-1 pb-3">
      {item.task && <p className="mb-2 text-xs text-subtle wrap-anywhere">{item.task}</p>}<Log item={item} task={false} />
    </div></CollapsiblePanel>
  </Collapsible>}</Sections></div>;
}

const indicators = { running: 'running', completed: 'on', failed: 'failed', stopped: 'off' } as const;
function Today({ work, stop }: { work: Work[] } & Actions) {
  return <div className="grid h-full grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto p-2">{([['Running', true], ['Done', false]] as const).map(([title, running]) => {
    const own = work.filter(({ status }) => (status === 'running') === running);
    return own.length > 0 && <div key={title} className="min-w-0"><h3 className="flex h-6 items-center justify-between px-2 text-xs font-semibold text-subtle">{title}<span>{own.length}</span></h3>
      <ul className="grid min-w-0 gap-2">{own.map((item) => { const calls = callsOf(item); const Icon = item.kind === 'shell' ? TerminalIcon : SubagentsIcon; return <li key={item.id} className="min-w-0">
        <Card icon={<Icon size={16} className={`shrink-0 ${item.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />} title={<span className={item.kind === 'shell' ? 'font-mono' : ''}>{item.name}</span>}
          actions={<><StatusLabel indicator={indicators[item.status]}>{words[item.status]}</StatusLabel><Stop item={item} stop={stop} />
            {item.kind === 'subagent' && item.status === 'completed' && <CopyButton label="Copy result" onCopy={copy} />}{item.parts && <IconButton label="Open transcript"><ArrowRightIcon size={16} /></IconButton>}</>}>
          <div className="rule-t grid min-w-0 gap-2 px-3 py-2 leading-5">
            {item.owner && <p className="text-subtle">Started by {item.owner}</p>}
            {item.task && <p className="line-clamp-2 text-subtle"><span className="font-semibold text-muted">Task </span>{item.task}</p>}
            {calls.length > 0 && <p className="flex min-w-0 items-center gap-2 text-xs"><span className="truncate">{headline(calls)}</span><span className="shrink-0 text-subtle">{calls.length} calls</span></p>}
            {item.kind === 'shell' ? <Output text={item.output ?? 'No output yet'} /> : item.status === 'failed' ? <Notice role="status" form="line">{item.output}</Notice>
              : item.output ? <p className="line-clamp-4">{item.output}</p> : !item.parts && item.status === 'running' && <p>{item.progress}</p>}
            {item.kind === 'subagent' && !item.parts && <p className="text-subtle">This agent reports no transcript for subagents</p>}
          </div></Card></li>; })}</ul></div>;
  })}</div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('several');
  const [width, setWidth] = useState<'pane' | 'wide'>('pane');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [work, setWork] = useState(() => workFor('several'));
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const stop = (id: string) => setWork((items) => items.map((item) => item.id === id ? { ...item, status: 'stopped' } : item));
  const Design = design === 'a' ? ListAndLog : design === 'b' ? InPlace : Today;
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Subagents tab</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <div className="max-w-full overflow-x-auto"><Segments label="State" value={state} options={states} onChange={(next) => { setState(next); setWork(workFor(next)); }} /></div>
      <Segments label="Width" value={width} options={widths} onChange={setWidth} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-hidden">
      <div key={width} style={{ width: width === 'pane' ? 420 : 900 }} className="@container mx-auto h-full max-w-full min-w-80 resize-x overflow-hidden border-x border-line bg-sidebar">
        {work.length ? <Design key={`${design}-${state}`} work={work} stop={stop} />
          : <div className="grid h-full"><EmptyState icon={<SubagentsIcon size={16} />} title="No subagents yet" description="Subagents and background commands this thread starts are listed here." /></div>}
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
