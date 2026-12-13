import { Fragment, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { continuesToolGroup } from '@yokai/workbench-contract';
import type { Actions, AgentToolCall, AgentTurn } from '@yokai/workbench-contract';
import { Button, ChevronDownIcon, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, CopyButton, FileTextIcon, FolderIcon, SearchIcon, StatusLabel, TerminalIcon, TriangleAlertIcon, WrenchIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { MarkdownReply } from './markdown-reply';
import { countChanges, ToolDiff } from './tool-diff';

type Approval = NonNullable<AgentTurn['approval']>;
type OpenToolFile = (toolCallId: string, path: string, diffLine?: number) => void;
type TurnScope = { sessionId: string; turnId: string };
type DisclosureTarget = Actions['setActivityDisclosure']['args']['target'];
type SetDisclosure = (target: DisclosureTarget, open: boolean) => void;

const approvalLabels = {
  pending: 'Awaiting approval',
  approved: 'Allowed once',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

const toolLabels = {
  pending: 'Queued',
  in_progress: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  unconfirmed: 'Outcome unconfirmed',
};

const toolVerbs = {
  read: { active: 'Reading', done: 'Read', other: 'Read' },
  edit: { active: 'Editing', done: 'Edited', other: 'Edit' },
  execute: { active: 'Running', done: 'Ran', other: 'Run' },
};

const toolIcons = { read: FileTextIcon, edit: ComposeIcon, execute: TerminalIcon };

const statusIndicators = {
  pending: undefined, in_progress: 'running', completed: 'on', failed: 'failed', unconfirmed: 'attention',
} as const;

const outputTailLines = 4;

const responseLabels = {
  running: 'Responding',
  completed: 'Response complete',
  stopped: 'Response stopped',
  failed: 'Response failed',
  interrupted: 'Response interrupted',
};

const planLabels = { pending: 'Pending', in_progress: 'In progress', completed: 'Completed' };

function formatDuration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}h ` : ''}${hours || minutes ? `${minutes}m ` : ''}${seconds % 60}s`;
}

function summarizeCalls(calls: AgentToolCall[]) {
  const count = (kind: AgentToolCall['kind']) => calls.filter((call) => call.kind === kind).length;
  const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
  const [reads, edits, commands] = [count('read'), count('edit'), count('execute')];
  const others = calls.length - reads - edits - commands;
  const text = [
    reads && `read ${plural(reads, 'file')}`, edits && `edited ${edits}`,
    commands && `ran ${plural(commands, 'command')}`, others && `used ${plural(others, 'tool')}`,
  ].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function CallOutcome({ calls }: { calls: AgentToolCall[] }) {
  const having = (...statuses: AgentToolCall['status'][]) => calls.filter(({ status }) => statuses.includes(status)).length;
  const failed = having('failed');
  const unconfirmed = having('unconfirmed');
  const running = having('pending', 'in_progress');
  if (failed) return <StatusLabel indicator="failed">{failed} failed</StatusLabel>;
  if (unconfirmed) return <StatusLabel indicator="attention">{unconfirmed} unconfirmed</StatusLabel>;
  if (running) return <StatusLabel indicator="running">{running} running</StatusLabel>;
  return null;
}

function WorkingTime({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="tabular-nums">Working for {formatDuration(now - startedAt)}</span>;
}

function Disclosure({ label, summary, children, open, onOpenChange }: {
  label: ReactNode; summary?: ReactNode; children: ReactNode; open?: boolean; onOpenChange?(open: boolean): void;
}) {
  return <Collapsible className="min-w-0" open={open} onOpenChange={onOpenChange}>
    <CollapsibleTrigger className="group ui-focus-inside flex min-h-7.5 w-full min-w-0 items-center gap-2
      rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-raised aria-expanded:bg-panel after:hidden">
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

function ToolIcon({ kind, title, failed }: { kind?: AgentToolCall['kind']; title: string; failed: boolean }) {
  const Icon = kind ? toolIcons[kind]
    : title.startsWith('List files') ? FolderIcon : title.startsWith('Search') ? SearchIcon : WrenchIcon;
  return <Icon size={14} className={`shrink-0 ${failed ? 'text-danger' : 'text-subtle'}`} />;
}

function DetailsBlock({ label, text }: { label: string; text: string }) {
  return <pre tabIndex={0} aria-label={label} className="max-h-48 overflow-auto rounded-field bg-inset px-3 py-2 font-mono
    text-xs leading-5 text-muted whitespace-pre-wrap wrap-anywhere">{text}</pre>;
}

function ToolLabel({ call, title = '', kind, failed = false }: {
  call?: AgentToolCall; title?: string; kind?: AgentToolCall['kind']; failed?: boolean;
}) {
  const name = call?.title ?? title;
  const path = call?.diffs?.[0]?.path ?? call?.paths?.[0]?.path;
  const target = call?.kind === 'execute' ? call.command : call?.kind && path?.split(/[\\/]/).pop();
  const icon = <ToolIcon kind={call?.kind ?? kind} title={name} failed={failed || call?.status === 'failed'} />;
  if (!call?.kind || !target) return <span className="flex min-w-0 items-center gap-2">
    {icon}<span className="min-w-0 truncate text-ink" title={name}>{name}</span>
  </span>;
  const verbs = toolVerbs[call.kind];
  const active = call.status === 'in_progress';
  const files = new Set([...call.paths ?? [], ...call.diffs ?? []].map((file) => file.path)).size;
  return <span className="flex min-w-0 flex-1 items-center gap-2">
    {icon}
    <span className="sr-only">{name}</span>
    <span className={`shrink-0 ${active ? 'activity-shimmer' : 'text-ink'}`}>
      {active ? verbs.active : call.status === 'completed' ? verbs.done : verbs.other}
    </span>
    <code className="min-w-0 truncate bg-transparent p-0 font-mono" title={call.kind === 'execute' ? call.command : path}>{target}</code>
    {call.kind !== 'execute' && files > 1 && <span className="shrink-0 text-subtle">+{files - 1} more</span>}
  </span>;
}

/** A group says what it did, because agents do not all give their tools readable names. */
function describeGroup(group: [AgentToolCall, ...AgentToolCall[]]) {
  const [first] = group;
  if (!first.kind) {
    const title = group.every((call) => call.title === first.title) ? first.title : first.name ?? first.title;
    return { title, counted: false };
  }
  const verbs = toolVerbs[first.kind];
  const verb = group.some((call) => call.status === 'in_progress') ? verbs.active
    : group.every((call) => call.status === 'completed') ? verbs.done : verbs.other;
  if (first.kind === 'execute') return { title: `${verb} ${group.length} commands`, counted: true };
  const targets = group.map((call) => [...call.paths ?? [], ...call.diffs ?? []].map(({ path }) => path));
  if (targets.some((paths) => !paths.length)) return { title: 'Explored files', counted: false };
  const files = [...new Set(targets.flat())];
  return files.length === 1 ? { title: `${verb} ${files[0]!.split(/[\\/]/).pop()}`, counted: false }
    : { title: `${verb} ${files.length} files`, counted: files.length === group.length };
}

function ToolMeta({ call }: { call: AgentToolCall }) {
  const changes = call.status === 'completed' && !call.diffs?.some(({ truncated }) => truncated)
    ? call.diffs?.map(countChanges) : undefined;
  return <>
    {changes && changes.length > 0 && <span className="me-1.5 tabular-nums">
      <span className="text-positive">+{changes.reduce((total, { added }) => total + added, 0)}</span>{' '}
      <span className="text-danger">−{changes.reduce((total, { removed }) => total + removed, 0)}</span>
    </span>}
    {call.status === 'completed' ? <span className="sr-only">Completed</span>
      : <StatusLabel indicator={statusIndicators[call.status]}>{toolLabels[call.status]}</StatusLabel>}
  </>;
}

type ToolDetailsProps = { call: AgentToolCall; scope: TurnScope; openFile: OpenToolFile };

function ToolRow({ call, scope, openFile, setDisclosure }: ToolDetailsProps & { setDisclosure: SetDisclosure }) {
  const hasDetails = call.input || call.output || call.diffs?.length || (!call.kind && call.terminalOutput) ||
    ((call.kind === 'read' || call.kind === 'edit') && call.paths?.length) ||
    (call.kind === 'execute' && (call.command || call.terminalOutput));
  const output = call.kind === 'execute' && (call.status === 'in_progress' || call.status === 'failed') && !call.detailsOpen
    ? (call.terminalOutput ?? call.output)?.trimEnd().split('\n').slice(-outputTailLines).join('\n') : undefined;
  return <>
    {hasDetails ? <Disclosure label={<ToolLabel call={call} />} summary={<ToolMeta call={call} />} open={Boolean(call.detailsOpen)}
      onOpenChange={(open) => setDisclosure({ kind: 'details', toolCallId: call.id }, open)}>
      <ToolDetails call={call} scope={scope} openFile={openFile} />
    </Disclosure> : <div className="flex min-h-7.5 min-w-0 items-center justify-between gap-2 px-2 py-1 text-xs text-muted">
      <ToolLabel call={call} />
      <span className="shrink-0"><ToolMeta call={call} /></span>
    </div>}
    {output && <pre tabIndex={0} aria-label="Latest output" className="ms-7.5 me-2 mb-1 overflow-auto rounded-field bg-inset
      px-3 py-2 font-mono text-xs leading-5 text-muted whitespace-pre">{output}</pre>}
  </>;
}

function ShellDetails({ command, output }: { command?: string; output?: string }) {
  return <section aria-label="Shell details" className="min-w-0 overflow-hidden rounded-field bg-inset font-mono text-xs leading-5">
    <div className="flex items-start gap-2 px-3 py-2">
      {command && <pre tabIndex={0} aria-label="Command" className="max-h-24 min-w-0 flex-1 overflow-auto font-mono
        whitespace-pre-wrap wrap-anywhere"><span aria-hidden="true" className="text-subtle">$ </span>{command}</pre>}
      {output && <CopyButton label="Copy command output" className="ms-auto"
        onCopy={() => workbenchClient.agents.copyReplyCode(output)} />}
    </div>
    {output && <pre tabIndex={0} aria-label="Command output" className={`max-h-48 overflow-auto px-3 py-2 font-mono
      text-muted whitespace-pre ${command ? 'rule-t' : ''}`}>{output}</pre>}
  </section>;
}

function ToolDetails({ call, scope, openFile }: ToolDetailsProps) {
  const { kind, input, output, diffs, command, terminalOutput } = call;
  const paths = (kind === 'read' || kind === 'edit' ? call.paths ?? [] : [])
    .filter(({ path }) => !diffs?.some((diff) => diff.path === path));
  const terminal = kind === 'execute';
  const commandOutput = terminalOutput ?? output;
  // A search or another unclassified tool reports its result as streamed text; a file read only names its file.
  const result = kind ? output : commandOutput;

  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 pt-1 pb-2 ps-7.5">
    {paths.length > 0 && <ul aria-label="File paths" className="grid grid-cols-[minmax(0,1fr)] gap-1 text-muted">
      {paths.map(({ path, line }) => <li key={path}>
        <Button className="h-auto! max-w-full justify-start px-0 text-start whitespace-normal! text-muted hover:text-ink hover:underline"
          onClick={() => openFile(call.id, path)}>
          <FileTextIcon size={13} className="shrink-0 text-subtle" />
          <code className="min-w-0 bg-transparent p-0 font-mono wrap-anywhere">{path}{line ? `:${line}` : ''}</code>
        </Button>
      </li>)}
    </ul>}
    {diffs?.map((diff) => <ToolDiff key={diff.path} scope={{ ...scope, toolCallId: call.id }} {...diff}
      line={call.paths?.find(({ path }) => path === diff.path)?.line} onOpen={(diffLine) => openFile(call.id, diff.path, diffLine)} />)}
    {input && !(terminal && command) && <ToolField label="Input" text={input} />}
    {terminal ? (command || commandOutput) && <ShellDetails command={command} output={commandOutput} />
      : result && <ToolField label="Output" text={result} />}
  </div>;
}

function Step({ children }: { children: ReactNode }) {
  return <li className="activity-step min-w-0">{children}</li>;
}

/** Reasoning and tool calls in the order the agent reported them. */
function Timeline({ calls, thoughts, scope, openFile, setDisclosure }: {
  calls: AgentToolCall[]; thoughts: NonNullable<AgentTurn['thoughts']>;
  scope: TurnScope; openFile: OpenToolFile; setDisclosure: SetDisclosure;
}) {
  const groups: [AgentToolCall, ...AgentToolCall[]][] = [];
  for (const call of calls) {
    const group = groups.at(-1);
    const first = group?.[0];
    if (group && continuesToolGroup(first, call)) group.push(call);
    else groups.push([call]);
  }
  const reasoning = (items: typeof thoughts) => items.map((thought) => <Step key={`thought:${thought.after ?? ''}`}>
    <div className="px-2 py-1 text-ui text-muted">
      <span className="sr-only">Reasoning: </span><MarkdownReply text={thought.text} />
    </div>
  </Step>);

  return <ol className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
    {reasoning(thoughts.filter(({ after }) => !calls.some(({ id }) => id === after)))}
    {groups.map((group) => {
      const [first, ...rest] = group;
      const status = (['failed', 'in_progress', 'unconfirmed', 'pending'] as const)
        .find((value) => group.some((call) => call.status === value)) ?? 'completed';
      let row = <ToolRow call={first} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />;
      if (rest.length) {
        const { title, counted } = describeGroup(group);
        const counts = new Map<AgentToolCall['status'], number>();
        for (const call of group) counts.set(call.status, (counts.get(call.status) ?? 0) + 1);
        const statuses = counts.size === 1 ? toolLabels[first.status]
          : [...counts].map(([value, count]) => `${count} ${toolLabels[value].toLowerCase()}`).join(' · ');
        row = <Disclosure label={<ToolLabel title={title} kind={first.kind} failed={status === 'failed'} />}
          summary={status === 'completed' ? <>{!counted && `${group.length} calls`}<span className="sr-only"> {statuses}</span></>
            : `${group.length} calls · ${statuses}`}
          open={Boolean(first.groupOpen)} onOpenChange={(open) => setDisclosure({ kind: 'group', toolCallId: first.id }, open)}>
          <ul className="grid gap-0.5 ps-5">
            {group.map((call) => <li key={call.id} className="min-w-0">
              <ToolRow call={call} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
            </li>)}
          </ul>
        </Disclosure>;
      }
      return <Fragment key={first.id}>
        <Step>{row}</Step>
        {reasoning(thoughts.filter(({ after }) => group.some(({ id }) => id === after)))}
      </Fragment>;
    })}
  </ol>;
}

function ToolField({ label, text }: { label: string; text: string }) {
  return <div>
    <p className="mb-1 text-xs text-muted">{label}</p>
    <DetailsBlock label={label} text={text} />
  </div>;
}

export function TurnActivity({ sessionId, turn, openFile }: { sessionId: string; turn: AgentTurn; openFile: OpenToolFile }) {
  const [disclosureError, setDisclosureError] = useState<string>();
  const running = turn.status === 'running';
  const approvals = [...(turn.earlierApprovals ?? []), ...(turn.approval ? [turn.approval] : [])]
    .filter(({ status }) => status !== 'pending');
  const time = running && turn.startedAt !== undefined ? <WorkingTime startedAt={turn.startedAt} />
    : turn.elapsedMs !== undefined ? <span className="tabular-nums">Worked for {formatDuration(turn.elapsedMs)}</span> : null;
  if (!turn.plan?.length && !turn.toolCalls?.length && !turn.thoughts?.length && !approvals.length) {
    return time && <p className="flex min-h-control items-center text-xs text-muted">{time}</p>;
  }
  const summary = turn.approval?.status === 'pending' ? approvalLabels.pending : responseLabels[turn.status];
  const scope = { sessionId, turnId: turn.id };
  function setDisclosure(target: DisclosureTarget, open: boolean) {
    setDisclosureError(undefined);
    void workbenchClient.agents.setActivityDisclosure({ ...scope, target, open }).catch((error: unknown) => {
      setDisclosureError(error instanceof Error ? error.message : 'Could not save the Activity panel state.');
    });
  }
  const waiting = turn.approval?.status === 'pending';
  const current = turn.toolCalls?.filter(({ status }) => status === 'in_progress').at(-1);
  const lastThought = turn.thoughts?.at(-1);
  const thinking = running && !waiting && !current && !turn.response && Boolean(lastThought) &&
    lastThought?.after === turn.toolCalls?.at(-1)?.id;
  const activity = running ? current?.title ?? (thinking ? 'Thinking' : undefined) : undefined;
  return <>
  <Collapsible className="min-w-0" open={running || Boolean(turn.activityOpen)} disabled={running}
    onOpenChange={(open) => { if (!running) setDisclosure({ kind: 'activity' }, open); }}>
    <CollapsibleTrigger className="group ui-focus-inside -ms-2 after:hidden flex min-h-control w-[calc(100%+0.5rem)] min-w-0 flex-wrap items-center
      gap-x-2.5 gap-y-0.5 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-white/4
      aria-disabled:cursor-default aria-disabled:opacity-100 aria-disabled:hover:bg-transparent">
      <span className="text-ink">{time ?? <><span>Activity</span> <span aria-hidden="true">·</span> <span>{summary}</span></>}</span>
      {waiting ? <StatusLabel indicator="attention">Waiting for you</StatusLabel>
        : activity ? <span className="activity-shimmer min-w-0 truncate">{activity}</span>
          : Boolean(turn.toolCalls?.length) && <span>{summarizeCalls(turn.toolCalls ?? [])}</span>}
      {Boolean(turn.toolCalls?.length) && !running && <CallOutcome calls={turn.toolCalls ?? []} />}
      <span aria-hidden="true" className="shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none">
        <ChevronDownIcon size={13} />
      </span>
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 pb-1 text-xs">
        {Boolean(turn.plan?.length) && <section aria-label="Agent plan">
          <h3 className="flex items-center gap-2 px-2 py-1 text-muted"><FileTextIcon size={14} />Agent plan</h3>
          <ol className="list-decimal ps-9 pe-2">
            {turn.plan?.map(({ content, status }, index) => <li key={`${index}:${content}`} className="py-1 wrap-anywhere">
              {content} <span className="text-muted">· {planLabels[status]}</span>
            </li>)}
          </ol>
        </section>}
        {Boolean(turn.toolCalls?.length || turn.thoughts?.length) && <section className="min-w-0" aria-label={turn.toolCalls?.length ? 'Tool calls' : 'Reasoning'}>
          <Timeline calls={turn.toolCalls ?? []} thoughts={turn.thoughts ?? []}
            scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
        </section>}
        {approvals.length > 0 && <section aria-label="Approval decisions">
          <h3 className="flex items-center gap-2 py-1 text-muted"><WrenchIcon size={14} />Approval decisions</h3>
          <ul className="ps-3.5">{approvals.map((approval) => <li key={approval.id}>
            {approval.details ? <Disclosure label={<span className="min-w-0 flex-1 wrap-anywhere">{approval.description}</span>}
              summary={approvalLabels[approval.status]}>
              <div className="px-2 pb-2"><DetailsBlock label="Operation details" text={approval.details} /></div>
            </Disclosure> : <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-2 py-1.5">
              <span className="min-w-0 wrap-anywhere">{approval.description}</span>
              <span className="text-muted">{approvalLabels[approval.status]}</span>
            </div>}
          </li>)}</ul>
        </section>}
      </div>
    </CollapsiblePanel>
  </Collapsible>
  {disclosureError && <p role="alert" className="text-xs text-muted">{disclosureError}</p>}
  </>;
}

export function PendingApproval({ approval, provider, disabled, onAnswer }: {
  approval: Approval;
  provider: string;
  disabled: boolean;
  onAnswer(approve: boolean): void;
}) {
  return <section aria-label="Approval required"
    className="grid min-w-0 gap-2.5 rounded-field bg-caution-soft p-3">
    <div className="flex items-start gap-2">
      <TriangleAlertIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-caution" />
      <div className="min-w-0">
        <h3 className="text-ui font-semibold text-caution">{provider} needs your approval</h3>
        <p className="text-xs leading-5 text-muted wrap-anywhere">{approval.description}</p>
      </div>
    </div>
    {approval.details && <DetailsBlock label="Operation details" text={approval.details} />}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="secondary" disabled={disabled} onClick={() => onAnswer(false)}>Deny</Button>
      <Button variant="primary" data-agent-confirm={approval.description} disabled={disabled} onClick={() => onAnswer(true)}>Allow once</Button>
    </div>
  </section>;
}
