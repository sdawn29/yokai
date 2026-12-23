import { useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRightIcon, BrainIcon, CheckIcon, ChevronRightIcon, FileTypeIcon, StatusLabel } from '../../src';
import { Clock, Counts, icons, Live, Outcome } from '../chat-redesign/parts';
import type { Call, Step } from '../chat-redesign/parts';

const row = 'flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start text-xs text-muted';
/** What a row opened, held together by a line that hangs from the middle of its icon. */
const thread = 'rise relative m-0 list-none p-0 ps-6 before:pointer-events-none before:absolute before:inset-y-1 before:start-4 before:w-px before:bg-thread';
const isCall = (step: Step): step is Call => 'kind' in step;
const Turned = ({ open }: { open: boolean }) => <ChevronRightIcon size={12} className={`shrink-0 text-subtle motion-safe:transition-transform ${open ? 'rotate-90' : ''}`} />;

/** Its words, then what it touched. The icon keeps to one column whatever the row stands for. */
function Label({ call, within = false }: { call: Call; within?: boolean }) {
  const Icon = icons[call.kind];
  const file = call.kind === 'read' || call.kind === 'edit';
  // Its group has said what was done, so only the thing itself is left.
  if (within) return <><span className="sr-only">{call.verb}</span>{file && <FileTypeIcon path={call.target} />}<code className="min-w-0 truncate font-mono">{call.target}</code></>;
  return <><Icon className={`shrink-0 ${call.state === 'failed' ? 'text-danger' : 'text-subtle'}`} />
    <span className={`shrink-0 ${call.state === 'running' ? 'shimmer' : ''}`}>{call.verb}</span>
    {file && <FileTypeIcon path={call.target} />}<code className="min-w-0 truncate font-mono text-subtle">{call.target}</code></>;
}

const Ends = ({ call }: { call: Call }) => <>{call.add !== undefined && <Counts add={call.add} del={call.del ?? 0} />}
  {call.note && <span data-meta className="shrink-0 text-subtle">{call.note}</span>}{/* The shimmering word already says that it runs. */}
  {call.state && call.state !== 'running' && <span className="shrink-0"><Outcome state={call.state} /></span>}</>;

const Detail = ({ children }: { children: ReactNode }) => <div data-detail className="rise mt-1 mb-2 ms-8 me-2 overflow-hidden rounded-field bg-sidebar">{children}</div>;

function CallRow({ call, within }: { call: Call; within?: boolean }) {
  const [open, setOpen] = useState(Boolean(call.open));
  if (call.detail) return <><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${row} hover:bg-raised hover:text-ink`}><Label call={call} within={within} /><Ends call={call} /><Turned open={open} /></button>
    {open && <Detail>{call.detail}</Detail>}</>;
  // A file that was only read has nothing to unfold, so its row opens the file.
  if (call.kind === 'read' && !call.state) return <button type="button" className={`group/file ${row} hover:bg-raised hover:text-ink`}><Label call={call} within={within} /><span className="sr-only">, open file</span>
    <ArrowRightIcon size={12} className="shrink-0 text-subtle opacity-0 group-hover/file:opacity-100 group-focus-visible/file:opacity-100" /></button>;
  return <div className={row}><Label call={call} within={within} /><Ends call={call} /></div>;
}

const groupFrom = 3;
const nouns = { read: 'files', edit: 'files', run: 'commands', search: 'searches', list: 'folders', tool: 'tools' };
const did = { read: 'Read', edit: 'Edited', run: 'Ran', search: 'Made', list: 'Listed', tool: 'Used' };

/** Finished calls of one kind in a row. It names the first two, so it often need not be opened. */
function Group({ calls }: { calls: Call[] }) {
  const [open, setOpen] = useState(false);
  const { kind } = calls[0]!;
  const Icon = icons[kind];
  const add = calls.reduce((sum, call) => sum + (call.add ?? 0), 0);
  const del = calls.reduce((sum, call) => sum + (call.del ?? 0), 0);
  return <><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${row} hover:bg-raised hover:text-ink`}>
    <Icon className="shrink-0 text-subtle" /><span className="shrink-0">{did[kind]} {calls.length} {nouns[kind]}</span>
    {!open && <span className="min-w-0 truncate font-mono text-subtle">{calls.slice(0, 2).map(({ target }) => target).join(', ')}</span>}
    {!open && <span data-meta className="shrink-0 text-subtle">+{calls.length - 2} more</span>}
    {add + del > 0 && <Counts add={add} del={del} />}<Turned open={open} /></button>
    {open && <ul className={thread}>{calls.map((call, index) => <li key={index} className="min-w-0"><CallRow call={call} within /></li>)}</ul>}</>;
}

/** Neighbours of one kind gather, except a call that still runs, waits or went wrong, which always has its own row. */
function gather(steps: Step[]) {
  const runs: Step[][] = [];
  for (const step of steps) {
    const last = runs.at(-1)?.[0];
    if (last && isCall(last) && isCall(step) && last.kind === step.kind && !last.state && !step.state) runs.at(-1)!.push(step);
    else runs.push([step]);
  }
  return runs.flatMap((run) => run.length >= groupFrom ? [run] : run.map((step) => [step]));
}

/** What the closed line's icon stands for: the most telling thing the turn did. */
const telling = ['edit', 'run', 'tool', 'read', 'list', 'search'] as const;

export function WorkLine({ summary, steps, failed, live, from, open: first = false }: { summary?: string; steps: Step[]; failed?: number; live?: ReactNode; from?: number; open?: boolean }) {
  const [open, setOpen] = useState(first);
  const calls = steps.filter(isCall);
  // One call needs no line about it.
  if (!live && steps.length === 1 && calls[0]) return <div className="-mx-2 min-w-0"><CallRow call={calls[0]} /></div>;
  const kind = telling.find((name) => calls.some((call) => call.kind === name));
  const Icon = kind ? icons[kind] : BrainIcon;
  return <div className="-mx-2 min-w-0">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${row} hover:bg-raised hover:text-ink`}>
      {live ? open ? <Live label="Working" /> : live : <><Icon className="shrink-0 text-subtle" /><span className={`min-w-0 truncate ${open ? 'text-ink' : ''}`}>{summary}</span></>}
      {failed && <span className="shrink-0"><StatusLabel indicator="failed">{failed} failed</StatusLabel></span>}
      <Turned open={open} />{from !== undefined && <Clock from={from} />}</button>
    {open && <ol className={`${thread} grid grid-cols-[minmax(0,1fr)]`}>{gather(steps).map((run, index) => {
      const step = run[0]!;
      if ('thought' in step) return <li key={index} className="px-2 pt-2 pb-1 text-xs leading-5 text-muted"><span className="sr-only">Reasoning: </span>{step.thought}</li>;
      if ('plan' in step) return <li key={index} className={row}><CheckIcon className="shrink-0 text-positive" /><span className="font-semibold text-ink">{step.plan}</span></li>;
      return <li key={index} className="min-w-0">{run.length > 1 ? <Group calls={run as Call[]} /> : <CallRow call={step} />}</li>;
    })}</ol>}
  </div>;
}
