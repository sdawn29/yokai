import { createContext, use, useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, CheckIcon, ChevronDownIcon, ChevronRightIcon, CommandIcon, ComposeIcon, CopyButton, CornerDownLeftIcon, FileTextIcon, FileTypeIcon, FolderIcon,
  ForkIcon, IconButton, Keycaps, RetryIcon, SearchIcon, Spinner, StatusLabel, SubagentsIcon, TerminalIcon, WrenchIcon } from '../../src';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';

export const copy = () => Promise.resolve();
export const Claude = () => <img src={claude} alt="" width={16} height={16} className="shrink-0" />;
const body = 'M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z';

export function Mark({ size = 16, working = false }: { size?: number; working?: boolean }) {
  const mask = useId();
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="shrink-0 text-ink">
    <mask id={mask}><rect width="24" height="24" fill="white" /><g className={working ? 'look' : ''} fill="black">
      <ellipse cx="9" cy="11.5" rx="1.5" ry="2.9" /><ellipse cx="15" cy="11.5" rx="1.5" ry="2.9" /></g></mask>
    <path mask={`url(#${mask})`} fill="currentColor" d={body} />
  </svg>;
}

export const Counts = ({ add, del }: { add: number; del: number }) => <span className="shrink-0 text-xs tabular-nums">
  <span className="text-positive">+{add}</span> <span className="text-danger">−{del}</span></span>;

/** Draws every card in a reply as part of the text: no edge, fill or header bar. */
export const Seamless = createContext(false);
export const quiet = 'opacity-0 transition-opacity group-hover/widget:opacity-100 group-focus-within/widget:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none';

/** The one card. Header, sections split by rules, footer. Never a box inside it. */
export function Card({ icon, title, meta, actions, footer, children, dock = false, pinned = false, bare = false, label }: {
  /** Seamless, what it shows needs no title: its actions float over the corner. */
  bare?: boolean;
  /** Its actions always show, for a button with words. */
  pinned?: boolean;
  icon?: ReactNode; title: ReactNode; meta?: ReactNode; actions?: ReactNode; footer?: ReactNode; children?: ReactNode; dock?: boolean; label: string;
}) {
  if (use(Seamless) && !dock) return <section aria-label={label} data-boxed={pinned || undefined} className="seamless group/widget relative min-w-0 text-xs">
    {bare ? <><h4 className="sr-only">{title}</h4><div className={`absolute end-1 top-1 z-10 flex rounded-control bg-canvas ${quiet}`}>{actions}</div></> : <div className="flex min-h-control items-center gap-2">
      <h4 className="min-w-0 text-xs font-semibold wrap-anywhere">{title}</h4>{meta && <span data-meta className="min-w-0 truncate text-subtle">{meta}</span>}
      <span className={`ms-auto flex shrink-0 items-center gap-1 ${pinned ? '' : quiet}`}>{actions}</span></div>}
    {children}
    {footer && <div className="flex flex-row-reverse flex-wrap justify-end gap-2 pt-3">{footer}</div>}
  </section>;
  return <section aria-label={label} className={`group min-w-0 overflow-hidden border border-solid border-line bg-sidebar text-xs ${dock ? 'rounded-surface' : 'rounded-field'}`}>
    <div className="flex min-h-9 items-center gap-2 py-1 ps-3 pe-1">
      {icon}<h4 className="min-w-0 text-xs font-semibold wrap-anywhere">{title}</h4>
      {meta && <span className="min-w-0 truncate text-subtle">{meta}</span>}
      <span className="ms-auto flex shrink-0 items-center gap-1">{actions}</span>
    </div>
    {children}
    {footer && <div className="rule-t flex flex-wrap items-center justify-end gap-2 p-2">{footer}</div>}
  </section>;
}

export function You({ children, steered }: { children: ReactNode; steered?: boolean }) {
  return <div className="group/you flex min-w-0 flex-col items-end">
    <div className="max-w-[80%] min-w-0">
      <p className="rounded-surface bg-raised px-4 py-2 text-chat wrap-anywhere">{children}</p>
      {steered && <p className="mt-1 flex items-center justify-end gap-1 pe-2 text-xs text-muted"><CheckIcon size={12} className="text-positive" />Steered</p>}
    </div>
    <span className="-me-1.5 -mb-2 mt-1 flex shrink-0 items-center gap-1 opacity-0 group-focus-within/you:opacity-100 group-hover/you:opacity-100">
      <time className="px-1 text-caption text-subtle">5 min ago</time><IconButton label="Edit and resend"><ComposeIcon /></IconButton><CopyButton label="Copy message" onCopy={copy} />
    </span>
  </div>;
}

export const Mention = ({ name }: { name: string }) => <span className="ui-mention"><FileTypeIcon path={name} />{name}</span>;

export type Call = { kind: 'read' | 'edit' | 'run' | 'search' | 'list' | 'tool'; verb: string; target: string; add?: number; del?: number; state?: 'failed' | 'running' | 'queued' | 'unconfirmed'; note?: string; detail?: ReactNode; open?: boolean };
export type Step = Call | { thought: string } | { plan: string };
export const icons = { read: FileTextIcon, edit: ComposeIcon, run: TerminalIcon, search: SearchIcon, list: FolderIcon, tool: WrenchIcon };
const outcomes = { failed: ['failed', 'Failed'], running: ['running', 'Running'], queued: [undefined, 'Queued'], unconfirmed: ['attention', 'Outcome unconfirmed'] } as const;
export const Outcome = ({ state }: Pick<Call, 'state'>) => state && <StatusLabel indicator={outcomes[state][0]}>{outcomes[state][1]}</StatusLabel>;

function CallRow({ call }: { call: Call }) {
  const [open, setOpen] = useState(Boolean(call.open));
  const Icon = icons[call.kind];
  const line = <>
    <Icon className={`shrink-0 ${call.state === 'failed' ? 'text-danger' : 'text-subtle'}`} />
    <span className={`shrink-0 ${call.state === 'running' ? 'shimmer' : 'text-ink'}`}>{call.verb}</span>
    {(call.kind === 'read' || call.kind === 'edit') && <FileTypeIcon path={call.target} />}
    <code className="min-w-0 truncate font-mono">{call.target}</code>
    <span className="ms-auto flex shrink-0 items-center gap-2 text-subtle">
      {call.note}
      {call.add !== undefined && <Counts add={call.add} del={call.del ?? 0} />}
      <Outcome state={call.state} />
      <span className="grid w-3 place-items-center">{call.detail && <ChevronRightIcon size={12} className={`motion-safe:transition-transform ${open ? 'rotate-90' : ''}`} />}</span>
    </span></>;
  const row = 'flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start text-xs text-muted';
  return <li className="min-w-0">
    {call.detail ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${row} hover:bg-raised`}>{line}</button> : <div className={row}>{line}</div>}
    {open && call.detail && <div data-detail className="rise my-1 ms-8 me-2 overflow-hidden rounded-field border border-solid border-line bg-sidebar">{call.detail}</div>}
  </li>;
}

/** The log: bare rows on one 16 px icon column. The line says what was done, not how many calls it took. */
export function Work({ summary, time, steps, add, del, failed, live, from, open: first = false }: {
  summary?: string; time?: string; steps: Step[]; add?: number; del?: number; failed?: number; live?: ReactNode; from?: number; open?: boolean;
}) {
  const [open, setOpen] = useState(first);
  return <div className="-mx-2 min-w-0">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start text-xs text-muted hover:bg-raised hover:text-ink">
      {live ?? <><ChevronRightIcon size={12} className={`mx-0.5 shrink-0 text-subtle motion-safe:transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="min-w-0 truncate">{summary}</span></>}
      {add !== undefined && <Counts add={add} del={del ?? 0} />}
      {failed && <StatusLabel indicator="failed">{failed} failed</StatusLabel>}
      {from !== undefined && <Clock from={from} />}
      {time && <span className="ms-auto shrink-0 tabular-nums text-subtle">{time}</span>}
    </button>
    {open && <ol className="rise m-0 grid list-none grid-cols-[minmax(0,1fr)] p-0">{steps.map((step, index) =>
      'thought' in step ? <li key={index} className="py-1 ps-8 pe-2 text-xs leading-5 text-muted"><span className="sr-only">Reasoning: </span>{step.thought}</li>
        : 'plan' in step ? <li key={index} className="flex min-h-7.5 items-center gap-2 px-2 text-xs"><CheckIcon className="shrink-0 text-positive" /><span className="font-semibold">{step.plan}</span></li>
          : <CallRow key={index} call={step} />)}</ol>}
  </div>;
}

export function Clock({ from }: { from: number }) {
  const [now, setNow] = useState(from);
  useEffect(() => { const timer = setInterval(() => setNow((value) => value + 1), 1000); return () => clearInterval(timer); }, []);
  return <span data-meta className="ms-auto shrink-0 tabular-nums text-subtle">{now >= 60 ? `${Math.floor(now / 60)}m ` : ''}{now % 60}s</span>;
}

export const Live = ({ label, target }: { label: string; target?: string }) => <>
  <Mark working /><span className="shimmer shrink-0">{label}</span>{target && <code className="min-w-0 truncate font-mono">{target}</code>}</>;

/** Metadata and actions of a finished reply on one line. */
export function Foot({ latest, meta }: { latest?: boolean; meta: string }) {
  return <div className={`-ms-1.5 flex min-h-control items-center gap-1 text-xs text-subtle ${latest ? '' : 'absolute top-full'}`}>
    <span className={`flex ${latest ? '' : 'opacity-0 group-focus-within/turn:opacity-100 group-hover/turn:opacity-100'}`}>
      <CopyButton label="Copy reply" onCopy={copy} /><IconButton label="Fork conversation"><ForkIcon /></IconButton>
      {latest && <IconButton label="Retry"><RetryIcon /></IconButton>}
    </span>
    <span className={`min-w-0 truncate tabular-nums ${latest ? '' : 'opacity-0 group-focus-within/turn:opacity-100 group-hover/turn:opacity-100'}`}>{meta}</span>
  </div>;
}

export const Diff = ({ rows }: { rows: string[] }) => <pre tabIndex={0} aria-label="Diff" className="m-0 overflow-x-auto py-1 font-mono text-xs leading-5">
  {rows.map((row, index) => <div key={index} className={`flex px-3 ${row[0] === '+' ? 'bg-positive/10' : row[0] === '-' ? 'bg-danger/10' : 'text-muted'}`}>
    <span className={`w-4 shrink-0 select-none ${row[0] === '+' ? 'text-positive' : row[0] === '-' ? 'text-danger' : ''}`}>{row[0]}</span>{row.slice(1)}</div>)}</pre>;

export const Output = ({ command, children }: { command: string; children: string }) => <div className="font-mono text-xs leading-5">
  <div className="flex items-start gap-2 py-1 ps-3 pe-1"><span className="min-w-0 flex-1 py-1 wrap-anywhere"><span className="text-subtle">$ </span>{command}</span><CopyButton label="Copy command output" onCopy={copy} /></div>
  <pre tabIndex={0} className="rule-t m-0 max-h-48 overflow-auto px-3 py-2 font-mono text-muted">{children}</pre></div>;

const files: [string, number, number, string?][] = [['sample.test.ts', 14, 6], ['temp-dir.ts', 22, 0, 'New'], ['package.json', 1, 1]];
export function Files() {
  return <Card pinned label="Changed files" title="3 files changed" meta={<Counts add={37} del={7} />} actions={<Button variant="secondary" className="text-xs">View changes</Button>}>
    <ul className="rule-t m-0 list-none p-1">{files.map(([name, add, del, note]) => <li key={name}>
      <button type="button" className="flex h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start hover:bg-raised">
        <FileTypeIcon path={name} /><code className="min-w-0 truncate font-mono">{name}</code>{note && <span data-meta className="text-subtle">{note}</span>}<span className="ms-auto"><Counts add={add} del={del} /></span></button></li>)}</ul>
  </Card>;
}

export const Enter = () => <span aria-hidden="true" className="flex items-center opacity-50"><CommandIcon size={12} /><CornerDownLeftIcon size={12} /></span>;
export const Cap = ({ children }: { children: string }) => <span className="opacity-60 group-focus-within:opacity-100"><Keycaps keys={children} /></span>;

const plan = ['Find why the test is flaky', 'Give each test its own folder', 'Run the suite twice', 'Update the notes'];
/** Everything about the running turn, as the top of the message box. */
export function Progress({ step = 3, agents = true }: { step?: number; agents?: boolean }) {
  const [open, setOpen] = useState(false);
  return <div className="rule-b p-1 text-xs">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start hover:bg-raised">
      <span className="shrink-0 tabular-nums text-subtle">Step {step} of 4</span><span className="min-w-0 truncate">{plan[step - 1]}</span>
      <span aria-hidden="true" className="ms-auto flex shrink-0 gap-1">{plan.map((name, index) => <i key={name} className={`h-1 w-3 rounded-sm ${index < step - 1 ? 'bg-muted' : index === step - 1 ? 'bg-ink' : 'bg-selected'}`} />)}</span>
      <ChevronDownIcon size={12} className={`shrink-0 text-subtle motion-safe:transition-transform ${open ? '' : 'rotate-180'}`} />
    </button>
    {open && <ol className="rise m-0 list-none p-0">{plan.map((name, index) => <li key={name} className="flex min-h-7.5 items-center gap-2 px-2">
      <span className="grid w-4 place-items-center">{index < step - 1 ? <CheckIcon size={12} className="text-positive" /> : index === step - 1 ? <Spinner /> : <i className="size-1 rounded-sm bg-subtle" />}</span>
      <span className={index === step - 1 ? 'text-ink' : 'text-muted'}>{name}</span></li>)}</ol>}
    {agents && <button type="button" className="flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start hover:bg-raised">
      <SubagentsIcon className="shrink-0 text-subtle" /><span className="min-w-0 truncate">Explore: other tests that share a file</span>
      <span className="ms-auto shrink-0 text-subtle">6 calls</span><StatusLabel indicator="running">Running</StatusLabel></button>}
  </div>;
}
