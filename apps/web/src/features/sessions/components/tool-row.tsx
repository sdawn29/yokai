import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Actions, AgentToolCallView } from '@yokai/workbench-contract';
import { Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, CopyButton, FileTextIcon, FolderIcon, SearchIcon,
  StatusLabel, TerminalIcon, WrenchIcon, FileTypeIcon, Notice, Loading } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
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

export const toolVerbs = {
  read: { active: 'Reading', done: 'Read', other: 'Read' },
  edit: { active: 'Editing', done: 'Edited', other: 'Edit' },
  execute: { active: 'Running', done: 'Ran', other: 'Run' },
};

const toolIcons = { read: FileTextIcon, edit: ComposeIcon, execute: TerminalIcon };

const statusIndicators = {
  pending: undefined, in_progress: 'running', completed: 'on', failed: 'failed', unconfirmed: 'attention',
} as const;

export function Disclosure({ label, summary, children, open, onOpenChange }: {
  label: ReactNode; summary?: ReactNode; children: ReactNode; open?: boolean; onOpenChange?(open: boolean): void;
}) {
  return <Collapsible className="min-w-0" open={open} onOpenChange={onOpenChange}>
    <CollapsibleTrigger className="group flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control
      px-2 py-1 text-start text-xs text-muted hover:bg-raised aria-expanded:text-ink after:hidden">
      {label}
      {summary && <span className="ms-auto max-w-[45%] shrink-0 text-end text-subtle wrap-anywhere">{summary}</span>}
      <span aria-hidden="true" className={`${summary ? '' : 'ms-auto '}shrink-0 text-subtle transition-transform
        group-aria-expanded:rotate-90 motion-reduce:transition-none`}>
        <ChevronRightIcon size={12} />
      </span>
    </CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

function ToolIcon({ kind, title, failed }: { kind?: AgentToolCallView['kind']; title: string; failed: boolean }) {
  const Icon = kind ? toolIcons[kind]
    : title.startsWith('List files') ? FolderIcon : title.startsWith('Search') ? SearchIcon : WrenchIcon;
  return <Icon size={16} className={`shrink-0 ${failed ? 'text-danger' : 'text-subtle'}`} />;
}

export function DetailsBlock({ label, text }: { label: string; text: string }) {
  return <pre tabIndex={0} aria-label={label} className="max-h-48 overflow-auto font-mono text-xs leading-5 text-muted
    whitespace-pre-wrap wrap-anywhere">{text}</pre>;
}

/** A bare label goes without its icon, for the turn's header, which has the face. */
export function ToolLabel({ call, bare = false }: { call: AgentToolCallView; bare?: boolean }) {
  const name = call.title;
  const path = call.diffs?.[0]?.path ?? call.paths?.[0]?.path;
  const target = call.kind === 'execute' ? call.command : call.kind && path?.split(/[\\/]/).pop();
  const icon = !bare && <ToolIcon kind={call.kind} title={name} failed={call.status === 'failed'} />;
  if (!call.kind || !target) return <span className="flex min-w-0 items-center gap-2">
    {icon}<span className="min-w-0 truncate text-ink" title={name}>{name}</span>
  </span>;
  const verbs = toolVerbs[call.kind];
  const active = call.status === 'in_progress';
  const files = new Set([...call.paths ?? [], ...call.diffs ?? []].map((file) => file.path)).size;
  return <span className={`flex min-w-0 items-center gap-2 ${bare ? '' : 'flex-1'}`}>
    {icon}
    <span className="sr-only">{name}</span>
    <span className={`shrink-0 ${active ? 'activity-shimmer' : 'text-ink'}`}>
      {active ? verbs.active : call.status === 'completed' ? verbs.done : verbs.other}
    </span>
    {call.kind !== 'execute' && <FileTypeIcon path={target} />}
    <code className="min-w-0 truncate bg-transparent p-0 font-mono" title={call.kind === 'execute' ? call.command : path}>{target}</code>
    {call.kind !== 'execute' && files > 1 && <span className="shrink-0 text-subtle">+{files - 1} more</span>}
  </span>;
}

function ToolMeta({ call, answer }: { call: AgentToolCallView; answer?: string }) {
  const changes = call.status === 'completed' && !call.diffs?.some(({ truncated }) => truncated)
    ? call.diffs : undefined;
  return <span className="flex items-center gap-2">
    {answer && <span>{answer}</span>}
    {changes && changes.length > 0 && <span className="tabular-nums">
      <span className="text-positive">+{changes.reduce((total, { added }) => total + (added ?? 0), 0)}</span>{' '}
      <span className="text-danger">−{changes.reduce((total, { removed }) => total + (removed ?? 0), 0)}</span>
    </span>}
    {call.status === 'completed' ? <span className="sr-only">Completed</span>
      : <StatusLabel indicator={statusIndicators[call.status]}>{toolLabels[call.status]}</StatusLabel>}
  </span>;
}

type ToolDetailsProps = { call: AgentToolCallView; scope: TurnScope; openFile: OpenToolFile };

/** The details a row opens to, as one box under its label. */
export const detailsBox = 'my-1 ms-8 me-2 min-w-0 overflow-hidden rounded-field border border-solid border-line bg-sidebar';

export function ToolRow({ call, answer, scope, openFile, setDisclosure }: ToolDetailsProps & {
  /** How you answered when the agent asked to make this call. */
  answer?: string; setDisclosure: SetDisclosure;
}) {
  const hasDetails = call.bodyKey || ((call.kind === 'read' || call.kind === 'edit') && call.paths?.length) ||
    (call.kind === 'execute' && call.command);
  // A command still running or failed starts open until you choose otherwise.
  const open = call.detailsOpen ?? (call.kind === 'execute' && (call.status === 'failed' || call.status === 'in_progress'));
  return hasDetails ? <Disclosure label={<ToolLabel call={call} />} summary={<ToolMeta call={call} answer={answer} />} open={open}
      onOpenChange={(next) => setDisclosure({ kind: 'details', toolCallId: call.id }, next)}>
      <ToolDetails call={call} scope={scope} openFile={openFile} open={open} />
    </Disclosure> : <div className="flex min-h-7.5 min-w-0 items-center justify-between gap-2 px-2 py-1 text-xs text-muted">
      <ToolLabel call={call} />
      <span className="shrink-0 text-subtle"><ToolMeta call={call} answer={answer} /></span>
    </div>;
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
  return <section aria-label="Shell details" className="min-w-0 font-mono text-xs leading-5">
    <div className="flex items-start gap-2 px-3 py-2">
      {command && <pre tabIndex={0} aria-label="Command" className="max-h-24 min-w-0 flex-1 overflow-auto font-mono
        whitespace-pre-wrap wrap-anywhere"><span aria-hidden="true" className="text-subtle">$ </span>{command}</pre>}
      {output && <CopyButton label="Copy command output" className="ms-auto"
        onCopy={() => workbenchClient.agents.copyReplyCode(output)} />}
    </div>
    {output && <ShellOutput output={output} ruled={Boolean(command)} />}
  </section>;
}

function ToolDetails({ call, scope, openFile, open }: ToolDetailsProps & { open: boolean }) {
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

  return <div className={`grid grid-cols-[minmax(0,1fr)] [&>*+*]:rule-t ${detailsBox}`}>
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
      return text && <ToolDiff key={diff.path} scope={{ ...scope, toolCallId: call.id }} {...diff} {...text}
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
