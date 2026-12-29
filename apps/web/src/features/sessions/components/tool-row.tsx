import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Actions, AgentToolCallView } from '@yokai/workbench-contract';
import {
  ArrowRightIcon, Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, CopyButton, FileTextIcon, FolderIcon, GlobeIcon,
  ImageIcon, PlugIcon, SearchIcon, StatusLabel, SubagentsIcon, TerminalIcon, TrashIcon, WrenchIcon, FileTypeIcon, Notice, Loading, PlainButton,
} from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { callWords } from '../call-groups';
import type { Phase } from '../call-groups';
import { useTurnDetails } from '../data/turn-details';
import { ToolDiff } from './tool-diff';

export type OpenToolFile = (toolCallId: string, path: string, diffLine?: number) => void;
export type TurnScope = { sessionId: string; turnId: string };
export type DisclosureTarget = Actions['setActivityDisclosure']['args']['target'];
export type SetDisclosure = (target: DisclosureTarget, open: boolean) => void;

export const toolLabels = {
  pending: 'Queued',
  in_progress: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  unconfirmed: 'Outcome unconfirmed',
};

const toolIcons = {
  read: FileTextIcon, edit: ComposeIcon, delete: TrashIcon, move: ComposeIcon, run: TerminalIcon, search: SearchIcon, find: SearchIcon, list: FolderIcon,
  browse: GlobeIcon, fetch: GlobeIcon, web: GlobeIcon, tool: PlugIcon, agent: SubagentsIcon, page: ImageIcon, other: WrenchIcon,
};
export const phaseIcons = {
  explore: SearchIcon, change: ComposeIcon, run: TerminalIcon, browse: GlobeIcon, web: GlobeIcon, tool: PlugIcon, agent: SubagentsIcon, page: ImageIcon, other: WrenchIcon,
} satisfies Record<Phase, unknown>;

const statusIndicators = {
  pending: undefined, in_progress: 'running', completed: 'on', failed: 'failed', unconfirmed: 'attention',
} as const;

const row = 'flex min-h-7.5 w-full min-w-0 items-center gap-2 py-1 text-start text-xs text-muted';
/** A row in a card runs edge to edge. One outside starts where the text does. */
const rowShape = (card: boolean) => card ? 'rounded-none px-3' : 'rounded-control px-2';
/** Lines up what came back with the rows that have a mark at their end. */
const RowEnd = ({ children }: { children?: ReactNode }) => <span className="grid w-3 shrink-0 place-items-center">{children}</span>;

const outline = 'ui-squircle min-w-0 overflow-hidden border border-solid border-line';
/** The card a turn's line opens. */
export const logCard = `mx-2 mt-1 rounded-field ${outline}`;
/** The card a row opens, for its calls or its details. It starts at the row's icon. */
const rowCard = (card: boolean) => `mt-1 rounded-control ${card ? 'mx-3 mb-3' : 'mx-2 mb-2'} ${outline}`;
export const nestedCard = rowCard(true);
export const cardList = 'grid min-w-0 grid-cols-[minmax(0,1fr)] [&>li+li]:rule-t';

/** A row that opens. In a card what came back and the chevron are at its end, and outside one they follow the words. */
export function Disclosure({ label, summary, children, open, onOpenChange, card = false }: {
  card?: boolean; label: ReactNode; summary?: ReactNode; children: ReactNode; open?: boolean; onOpenChange?(open: boolean): void;
}) {
  return <Collapsible className="min-w-0" open={open} onOpenChange={onOpenChange}>
    <CollapsibleTrigger className={`group ${row} ${rowShape(card)} hover:bg-raised hover:text-ink after:hidden ${card ? 'aria-expanded:text-ink' : ''}`}>
      {label}
      {card && <span className="ms-auto" />}
      {summary && <span className="max-w-[45%] min-w-0 shrink-0 text-subtle wrap-anywhere has-[>.sr-only:only-child]:sr-only">{summary}</span>}
      {card ? <RowEnd><Chevron /></RowEnd> : <Chevron />}
    </CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

export const Chevron = () => <span aria-hidden="true" className="shrink-0 text-subtle transition-transform
  group-aria-expanded:rotate-90 motion-reduce:transition-none"><ChevronRightIcon size={12} /></span>;

export function LineCounts({ files }: { files: { added?: number; removed?: number }[] }) {
  const counted = files.filter(({ added }) => added !== undefined);
  return counted.length > 0 && <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{counted.reduce((total, { added }) => total + (added ?? 0), 0)}</span>{' '}
    <span className="text-danger">−{counted.reduce((total, { removed }) => total + (removed ?? 0), 0)}</span>
  </span>;
}

export function DetailsBlock({ label, text }: { label: string; text: string }) {
  return <pre tabIndex={0} aria-label={label} className="max-h-48 overflow-auto font-mono text-xs leading-5.5 text-muted
    whitespace-pre-wrap wrap-anywhere">{text}</pre>;
}

/** What it did, to what and where. A bare label goes without its icon and place, for the turn's line, which has the face. */
export function ToolLabel({ call, bare = false }: { call: AgentToolCallView; bare?: boolean }) {
  const { action, verb, subject, place, argument, file, code, purpose } = callWords(call);
  const shimmer = call.status === 'in_progress' ? 'activity-shimmer' : '';
  const Icon = toolIcons[action];
  const icon = !bare && <Icon size={16} className={`shrink-0 ${call.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />;
  if (!subject) return <span className="flex min-w-0 items-center gap-2">
    {icon}<span className={`min-w-0 truncate ${shimmer}`} title={verb}>{verb}</span>
  </span>;
  const files = file ? new Set([...call.paths ?? [], ...call.diffs ?? []].map(({ path }) => path)).size : 0;
  const Subject = code ? 'code' : 'span';
  return <span className="flex min-w-0 items-center gap-2">
    {icon}
    {/* A title that says more than the row does. */}
    {call.kind && <span className="sr-only">{call.title}</span>}
    <span className={`${purpose ? 'min-w-0 shrink-[0.5] truncate' : 'shrink-0'} ${shimmer}`} title={purpose ? verb : undefined}>{verb}</span>
    {file && <FileTypeIcon path={subject} />}
    <Subject className={`min-w-0 truncate ${code ? 'bg-transparent p-0 font-mono' : ''} ${purpose ? 'text-subtle' : 'text-ink'}`}
      title={call.kind === 'execute' ? call.command : (file && (call.diffs?.[0]?.path ?? call.paths?.[0]?.path)) || subject}>{subject}</Subject>
    {files > 1 && <span className="shrink-0 text-caption text-subtle">+{files - 1} more</span>}
    {!bare && place && <span title={place} className="min-w-0 shrink-[8] truncate text-subtle">{place}</span>}
    {!bare && argument && <span title={argument} className="min-w-0 shrink-[4] truncate text-subtle">{argument}</span>}
  </span>;
}

function ToolMeta({ call, answer }: { call: AgentToolCallView; answer?: string }) {
  const changes = call.status === 'completed' && !call.diffs?.some(({ truncated }) => truncated) && call.diffs;
  const silent = call.status === 'completed' || call.status === 'in_progress';
  if (silent && !answer && !changes && !call.result) return <span className="sr-only">{toolLabels[call.status]}</span>;
  return <span className="flex min-w-0 items-center gap-2 [&>.ui-status]:min-w-0 [&>.ui-status>span]:truncate">
    {answer && <span className="shrink-0 text-caption">{answer}</span>}
    {changes && <LineCounts files={changes} />}
    {silent && call.result && <span title={call.result} className="min-w-0 truncate tabular-nums">{call.result}</span>}
    {/* The shimmering word already shows that it runs. */}
    {silent ? <span className="sr-only">{toolLabels[call.status]}</span>
      : <StatusLabel indicator={statusIndicators[call.status]}>
        {call.status === 'failed' && call.result ? <span title={call.result}><span className="sr-only">Failed: </span>{call.result}</span> : toolLabels[call.status]}
      </StatusLabel>}
  </span>;
}

type ToolDetailsProps = { call: AgentToolCallView; scope: TurnScope; openFile: OpenToolFile };

/** The details a row opens to, with a fill that sets them apart from a list of calls. */
export const detailsCard = (card: boolean) => `${rowCard(card)} bg-ink/3`;

/** A row in a card that does not open. */
export const CardLine = ({ label, end }: { label: ReactNode; end: ReactNode }) => <div className={`${row} ${rowShape(true)}`}>
  {label}<span className="ms-auto shrink-0 text-subtle">{end}</span><RowEnd />
</div>;

export function ToolRow({ call, answer, scope, openFile, setDisclosure, card = false }: ToolDetailsProps & {
  /** How you answered when the agent asked to make this call. */
  answer?: string; setDisclosure: SetDisclosure; card?: boolean;
}) {
  const label = <ToolLabel call={call} />;
  const meta = <ToolMeta call={call} answer={answer} />;
  const [file, another] = call.paths ?? [];
  // A file that was only read has nothing to unfold.
  if (call.kind === 'read' && call.status === 'completed' && file && !another && !call.bodyKey)
    return <PlainButton className={`group/file ${row} ${rowShape(card)} hover:bg-raised hover:text-ink`} onClick={() => openFile(call.id, file.path)}>
      {label}{card && <span className="ms-auto" />}{meta}<span className="sr-only">Open file</span>
      <ArrowRightIcon size={12} className="shrink-0 text-subtle opacity-0 group-hover/file:opacity-100 group-focus-visible/file:opacity-100" />
    </PlainButton>;
  const hasDetails = call.bodyKey || ((call.kind === 'read' || call.kind === 'edit') && file) ||
    (call.kind === 'execute' && call.command);
  // A command still running or failed starts open until you choose otherwise.
  const open = call.detailsOpen ?? (call.kind === 'execute' && (call.status === 'failed' || call.status === 'in_progress'));
  return hasDetails ? <Disclosure card={card} label={label} summary={meta} open={open}
      onOpenChange={(next) => setDisclosure({ kind: 'details', toolCallId: call.id }, next)}>
      <ToolDetails call={call} scope={scope} openFile={openFile} open={open} card={card} />
    </Disclosure> : card ? <CardLine label={label} end={meta} /> : <div className={`${row} ${rowShape(false)}`}>{label}<span className="shrink-0 text-subtle">{meta}</span></div>;
}

/** Opens at the end, where a command reports how it went, and follows new output while you stay there. */
function ShellOutput({ output, ruled }: { output: string; ruled: boolean }) {
  const element = useRef<HTMLPreElement>(null);
  const following = useRef(true);
  useLayoutEffect(() => {
    if (following.current && element.current) element.current.scrollTop = element.current.scrollHeight;
  }, [output]);
  return <pre ref={element} tabIndex={0} aria-label="Command output" onScroll={(event) => {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    following.current = scrollHeight - clientHeight - scrollTop < 8;
  }} className={`max-h-48 overflow-auto px-3 py-2 font-mono text-muted whitespace-pre ${ruled ? 'rule-t' : ''}`}>{output}</pre>;
}

function ShellDetails({ command, output }: { command?: string; output?: string }) {
  return <section aria-label="Shell details" className="min-w-0 font-mono text-xs leading-5.5">
    <div className="flex items-start gap-2 px-3 py-2">
      {command && <pre tabIndex={0} aria-label="Command" className="max-h-24 min-w-0 flex-1 overflow-auto font-mono
        whitespace-pre-wrap wrap-anywhere"><span aria-hidden="true" className="text-subtle">$ </span>{command}</pre>}
      {output && <CopyButton label="Copy command output" className="ms-auto"
        onCopy={() => workbenchClient.agents.copyReplyCode(output)} />}
    </div>
    {output && <ShellOutput output={output} ruled={Boolean(command)} />}
  </section>;
}

function ToolDetails({ call, scope, openFile, open, card }: ToolDetailsProps & { open: boolean; card: boolean }) {
  const { kind, diffs, command } = call;
  const details = useTurnDetails({ ...scope, toolCallId: call.id }, call.bodyKey ?? '', open && Boolean(call.bodyKey));
  const body = details.data?.calls[0];
  const { input, output, terminalOutput } = body ?? {};
  const paths = (kind === 'read' || kind === 'edit' ? call.paths ?? [] : [])
    .filter(({ path }) => !diffs?.some((diff) => diff.path === path));
  const terminal = kind === 'execute';
  const commandOutput = terminalOutput ?? output;
  // A search or another unclassified tool reports its result as streamed text; a file read only names its file.
  const result = kind ? output : commandOutput;

  return <div className={`grid grid-cols-[minmax(0,1fr)] [&>*+*]:rule-t ${detailsCard(card)}`}>
    {paths.length > 0 && <ul aria-label="File paths" className="grid grid-cols-[minmax(0,1fr)] gap-1 px-3 py-2 text-muted">
      {paths.map(({ path, line }) => <li key={path}>
        <Button className="h-auto! max-w-full justify-start px-0 text-start whitespace-normal! text-muted hover:text-ink hover:underline"
          onClick={() => openFile(call.id, path)}>
          <FileTypeIcon path={path} size={16} />
          <code className="min-w-0 bg-transparent p-0 font-mono wrap-anywhere">{path}{line ? `:${line}` : ''}</code>
        </Button>
      </li>)}
    </ul>}
    {call.bodyKey && !body && (details.error ? <Notice role="status" form="line" className="px-3 py-2">Couldn’t load these details. {details.error.message}</Notice>
    : <Loading size="line" className="px-3 py-2">Loading details</Loading>)}
    {diffs?.map((diff) => {
      const text = body?.diffs?.find(({ path }) => path === diff.path);
      return text && <ToolDiff key={diff.path} named={diffs.length > 1} scope={{ ...scope, toolCallId: call.id }} {...diff} {...text}
        line={call.paths?.find(({ path }) => path === diff.path)?.line} onOpen={(diffLine) => openFile(call.id, diff.path, diffLine)} />;
    })}
    {input && !(terminal && command) && <ToolField label="Input" text={input} />}
    {terminal ? (command || commandOutput) && <ShellDetails command={command} output={commandOutput} />
      : result && <ToolField label="Output" text={result} />}
  </div>;
}

function ToolField({ label, text }: { label: string; text: string }) {
  return <div className="px-3 py-2">
    <p className="mb-1 text-xs text-muted">{label}</p>
    <DetailsBlock label={label} text={text} />
  </div>;
}
