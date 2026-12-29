// The tool rows and groups the app has today (A · Phases). The cards reuse their words.
import type { ReactNode } from 'react';
import {
  ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, FileTextIcon, FileTypeIcon, FolderIcon, GlobeIcon, PlugIcon, SearchIcon,
  StatusLabel, SubagentsIcon, TerminalIcon, TrashIcon,
} from '../../src';
import type { Call } from './calls';
import { phaseOf, phaseWords, subjects, verb } from './words';

const icons = { search: SearchIcon, find: SearchIcon, list: FolderIcon, read: FileTextIcon, edit: ComposeIcon, delete: TrashIcon, run: TerminalIcon, fetch: GlobeIcon, web: GlobeIcon, tool: PlugIcon, agent: SubagentsIcon };
export const phaseIcons = { explore: SearchIcon, change: ComposeIcon, run: TerminalIcon, web: GlobeIcon, tool: PlugIcon, agent: SubagentsIcon };
export const thread = 'relative min-w-0 ps-6 before:pointer-events-none before:absolute before:inset-y-1 before:start-4 before:w-px before:bg-thread';
export const row = 'flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 py-1 text-start text-xs text-muted';
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const Chevron = () => <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />;

export function Fold({ label, children, open = false }: { label: ReactNode; children?: ReactNode; open?: boolean }) {
  if (!children) return <div className={row}>{label}</div>;
  return <Collapsible defaultOpen={open} className="min-w-0">
    <CollapsibleTrigger className={`group ${row} hover:bg-raised hover:text-ink after:hidden`}>{label}<Chevron /></CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

export function Counts({ calls }: { calls: Call[] }) {
  const files = calls.flatMap(({ diffs }) => diffs ?? []);
  return files.length > 0 && <span className="shrink-0 tabular-nums"><span className="text-positive">+{files.reduce((sum, { added = 0 }) => sum + added, 0)}</span>{' '}
    <span className="text-danger">−{files.reduce((sum, { removed = 0 }) => sum + removed, 0)}</span></span>;
}
export const Failed = ({ calls }: { calls: Call[] }) => calls.some(({ status }) => status === 'failed') && <span className="shrink-0"><StatusLabel indicator="failed">1 failed</StatusLabel></span>;
export const Detail = ({ text }: { text?: string }) => text && <pre tabIndex={0} aria-label="Details" className="mt-1 mb-2 ms-8 me-2 max-h-48 overflow-auto rounded-field bg-ink/3 px-3 py-2 font-mono text-xs leading-5.5 whitespace-pre-wrap wrap-anywhere text-muted">{text}</pre>;

const files = ['read', 'edit', 'delete'];
const plain = ['tool', 'agent', 'web'];

/** What it did, to what and where. The place gives way first, then the subject. */
export function RowLabel({ call }: { call: Call }) {
  const { say, status } = call;
  const Icon = icons[say.action];
  const words = say.purpose ? sentence(say.purpose) : undefined;
  return <>
    <Icon size={16} className={`shrink-0 ${status === 'failed' ? 'text-danger' : 'text-subtle'}`} />
    <span className={`shrink-0 ${status === 'in_progress' ? 'activity-shimmer' : ''}`}>{words ?? verb(call)}</span>
    {files.includes(say.action) && <FileTypeIcon path={say.subject} />}
    <span title={say.subject} className={`min-w-0 truncate ${words ? 'text-subtle' : 'text-ink'} ${plain.includes(say.action) ? '' : 'font-mono'}`}>{say.subject}</span>
    {say.place && <span title={say.place} className="min-w-0 shrink-[8] truncate text-subtle">{say.action === 'tool' ? 'from' : say.action === 'agent' ? 'with' : 'in'} {say.place}</span>}
  </>;
}

/** What came back. */
export function RowResult({ call }: { call: Call }) {
  const { say, status } = call;
  return <>
    <Counts calls={[call]} />
    {status === 'failed' ? <span className="min-w-0 max-w-[45%] shrink-0 truncate"><StatusLabel indicator="failed">{say.result}</StatusLabel></span>
      : say.result && <span title={say.result} className="max-w-[35%] shrink-0 truncate tabular-nums text-subtle">{say.result}</span>}
  </>;
}

/** A command that runs or failed starts open. */
export const startsOpen = ({ status, command }: Call) => status === 'failed' || (status === 'in_progress' && Boolean(command));

export function Row({ call }: { call: Call }) {
  return <Fold open={startsOpen(call)} label={<><RowLabel call={call} /><RowResult call={call} /></>}>{call.say.detail && <Detail text={call.say.detail} />}</Fold>;
}

export function GroupLabel({ calls }: { calls: Call[] }) {
  const phase = phaseOf(calls[0]!);
  const Icon = phaseIcons[phase];
  const reads = calls.filter(({ say }) => say.action === 'read');
  const names = subjects(phase === 'explore' && reads.length ? reads : calls);
  return <>
    <Icon size={16} className="shrink-0 text-subtle" />
    <span className="shrink-0">{sentence(phaseWords(phase, calls))}</span>
    <span className={`min-w-0 truncate text-subtle ${plain.includes(calls[0]!.say.action) ? '' : 'font-mono'}`}>{names.slice(0, 2).join(', ')}</span>
    {names.length > 2 && <span className="shrink-0 text-caption text-subtle">+{names.length - 2} more</span>}
  </>;
}

export function Group({ calls }: { calls: Call[] }) {
  return <Fold label={<><GroupLabel calls={calls} /><Counts calls={calls} /></>}><ul className={thread}>{calls.map((call) => <li key={call.id}><Row call={call} /></li>)}</ul></Fold>;
}
