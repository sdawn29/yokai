import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { continuesToolGroup } from '@yokai/workbench-contract';
import type { Actions, AgentToolCall, AgentTurn } from '@yokai/workbench-contract';
import { Button, CheckIcon, ChevronDownIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, FileTextIcon, TerminalIcon, WrenchIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { ToolDiff } from './tool-diff';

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

const toolIcons = { read: FileTextIcon, edit: ComposeIcon, execute: TerminalIcon };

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

function WorkingTime({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="tabular-nums">Working for {formatDuration(now - startedAt)}</span>;
}

function Disclosure({ label, summary, children, open, onOpenChange }: {
  label: ReactNode; summary?: string; children: ReactNode; open?: boolean; onOpenChange?(open: boolean): void;
}) {
  return <Collapsible className="min-w-0" open={open} onOpenChange={onOpenChange}>
    <CollapsibleTrigger className="group flex min-h-control w-full min-w-0 items-center gap-2
      rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-white/4 hover:text-ink">
      {label}
      {summary && <span className="max-w-[45%] shrink-0 text-end text-subtle wrap-anywhere">{summary}</span>}
      <span className="ms-auto shrink-0 text-muted transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none">
        <ChevronDownIcon size={13} />
      </span>
    </CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

function DetailsBlock({ label, text, inset = false }: { label: string; text: string; inset?: boolean }) {
  return <pre tabIndex={0} aria-label={label} className={[
    'max-h-48 overflow-auto text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere',
    inset ? 'ui-inset bg-inset/45 p-2.5' : 'border-s border-ink/15 ps-2',
  ].join(' ')}>{text}</pre>;
}

function ToolLabel({ kind, title, command }: Pick<AgentToolCall, 'kind' | 'title' | 'command'>) {
  const Icon = kind ? toolIcons[kind] : WrenchIcon;
  return <span className="flex min-w-0 flex-1 items-center gap-2">
    <Icon size={14} className="shrink-0 text-muted" />
    {kind === 'execute' && command ? <>
      <span className="sr-only">{title}</span>
      <code className="min-w-0 truncate font-mono" title={command}>{command}</code>
    </> : <span className="min-w-0 truncate" title={title}>{title}</span>}
  </span>;
}

type ToolDetailsProps = { call: AgentToolCall; scope: TurnScope; openFile: OpenToolFile };

function ToolRow({ call, scope, openFile, setDisclosure }: ToolDetailsProps & { setDisclosure: SetDisclosure }) {
  const hasDetails = call.input || call.output || call.diffs?.length ||
    ((call.kind === 'read' || call.kind === 'edit') && call.paths?.length) ||
    (call.kind === 'execute' && (call.command || call.terminalOutput));
  return <li className="min-w-0">
    {hasDetails ? <Disclosure label={<ToolLabel kind={call.kind} title={call.title} command={call.command} />}
      summary={toolLabels[call.status]} open={Boolean(call.detailsOpen)}
      onOpenChange={(open) => setDisclosure({ kind: 'details', toolCallId: call.id }, open)}>
      <ToolDetails call={call} scope={scope} openFile={openFile} />
    </Disclosure> : <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-2 py-1.5">
      <ToolLabel kind={call.kind} title={call.title} />
      <span className="text-muted">{toolLabels[call.status]}</span>
    </div>}
  </li>;
}

function ShellDetails({ command, output, status }: {
  command?: string; output?: string; status: AgentToolCall['status'];
}) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  return <section aria-label="Shell details" className="ui-overlay-surface min-w-0 overflow-hidden rounded-field">
    <div className="flex min-h-control items-center justify-between gap-2 px-3 pt-1.5 text-muted">
      <span className="font-medium">Shell</span>
      {output && <Button onClick={async () => {
        try {
          await workbenchClient.agents.copyReplyCode(output);
          setCopyStatus('copied');
        } catch {
          setCopyStatus('failed');
        }
      }} className="text-xs" aria-label="Copy command output">
        {copyStatus === 'copied' ? 'Copied' : copyStatus === 'failed' ? 'Retry copy' : 'Copy'}
      </Button>}
    </div>
    {command && <pre tabIndex={0} aria-label="Command" className="max-h-24 overflow-auto px-3 py-2 font-mono
      text-xs whitespace-pre-wrap wrap-anywhere"><span aria-hidden="true" className="text-muted">$ </span>{command}</pre>}
    {output && <pre tabIndex={0} aria-label="Command output" className="rule-t max-h-48 overflow-auto bg-black/15 px-3 py-2
      font-mono text-xs text-muted whitespace-pre">{output}</pre>}
    <p className="rule-t flex items-center justify-end gap-1.5 px-3 py-1.5 text-muted">
      {status === 'completed' && <CheckIcon size={13} />}
      {status === 'completed' ? 'Success' : toolLabels[status]}
    </p>
  </section>;
}

function ToolDetails({ call, scope, openFile }: ToolDetailsProps) {
  const { kind, input, output, diffs, command, terminalOutput } = call;
  const paths = (kind === 'read' || kind === 'edit' ? call.paths ?? [] : [])
    .filter(({ path }) => !diffs?.some((diff) => diff.path === path));
  const terminal = kind === 'execute';
  const commandOutput = terminalOutput ?? output;

  return <div className="grid min-w-0 gap-2 pt-1 pb-2 ps-[30px] pe-2">
    {paths.length > 0 && <ul aria-label="File paths" className="grid gap-1 text-muted">
      {paths.map(({ path, line }) => <li key={path}>
        <Button className="max-w-full justify-start text-start underline decoration-ink/35 underline-offset-2"
          onClick={() => openFile(call.id, path)}>
          <FileTextIcon size={13} className="shrink-0 text-muted" />
          <code className="min-w-0 wrap-anywhere">{path}{line ? `:${line}` : ''}</code>
        </Button>
      </li>)}
    </ul>}
    {diffs?.map((diff) => <ToolDiff key={diff.path} scope={{ ...scope, toolCallId: call.id }} {...diff}
      line={call.paths?.find(({ path }) => path === diff.path)?.line} onOpen={(diffLine) => openFile(call.id, diff.path, diffLine)} />)}
    {input && !(terminal && command) && <ToolField label="Input" text={input} />}
    {terminal ? (command || commandOutput) && <ShellDetails command={command} output={commandOutput} status={call.status} />
      : output && <ToolField label="Output" text={output} />}
  </div>;
}

function ToolCalls({ calls, scope, openFile, setDisclosure }: {
  calls: AgentToolCall[]; scope: TurnScope; openFile: OpenToolFile; setDisclosure: SetDisclosure;
}) {
  const groups: [AgentToolCall, ...AgentToolCall[]][] = [];
  for (const call of calls) {
    const group = groups.at(-1);
    const first = group?.[0];
    if (group && continuesToolGroup(first, call)) group.push(call);
    else groups.push([call]);
  }

  return <ul className="grid gap-0.5">{groups.map(([first, ...rest]) => {
    if (!rest.length) return <ToolRow key={first.id} call={first} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />;
    const group = [first, ...rest];
    const title = rest.every((call) => call.title === first.title) ? first.title : first.name ?? first.title;
    const counts = new Map<AgentToolCall['status'], number>();
    for (const { status } of group) counts.set(status, (counts.get(status) ?? 0) + 1);
    const statuses = counts.size === 1 ? toolLabels[first.status]
      : [...counts].map(([status, count]) => `${count} ${toolLabels[status].toLowerCase()}`).join(' · ');
    return <li key={first.id} className="min-w-0">
      <Disclosure label={<ToolLabel kind={first.kind} title={title} />} summary={`${group.length} calls · ${statuses}`}
        open={Boolean(first.groupOpen)} onOpenChange={(open) => setDisclosure({ kind: 'group', toolCallId: first.id }, open)}>
        <ul className="ms-3.5 grid gap-0.5 border-s border-ink/15 ps-2">
          {group.map((call) => <ToolRow key={call.id} call={call} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />)}
        </ul>
      </Disclosure>
    </li>;
  })}</ul>;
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
  if (!turn.plan?.length && !turn.toolCalls?.length && !approvals.length) {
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
  return <>
  <Collapsible className="min-w-0" open={running || Boolean(turn.activityOpen)} disabled={running}
    onOpenChange={(open) => { if (!running) setDisclosure({ kind: 'activity' }, open); }}>
    <CollapsibleTrigger className="group inline-flex min-h-control max-w-full flex-wrap items-center gap-x-1.5
      rounded-control text-start text-xs text-muted hover:text-ink aria-disabled:hover:text-muted">
      {time ?? <><span>Activity</span><span aria-hidden="true">·</span><span>{summary}</span></>}
      <span className="shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none">
        <ChevronDownIcon size={13} />
      </span>
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <div className="ms-1.5 grid gap-2 border-s border-ink/15 ps-2 pb-1 text-xs">
        {Boolean(turn.plan?.length) && <section aria-label="Agent plan">
          <h3 className="flex items-center gap-2 py-1 text-muted"><FileTextIcon size={14} />Agent plan</h3>
          <ol className="list-decimal ps-9 pe-2">
            {turn.plan?.map(({ content, status }, index) => <li key={`${index}:${content}`} className="py-1 wrap-anywhere">
              {content} <span className="text-muted">· {planLabels[status]}</span>
            </li>)}
          </ol>
        </section>}
        {turn.toolCalls && turn.toolCalls.length > 0 && <section aria-label="Tool calls">
          <ToolCalls calls={turn.toolCalls} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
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

export function PendingApproval({ approval, disabled, onAnswer }: {
  approval: Approval;
  disabled: boolean;
  onAnswer(approve: boolean): void;
}) {
  return <section aria-label="Approval required" className="ui-overlay-surface grid min-w-0 gap-2 rounded-field p-3">
    <div className="flex items-start gap-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-control bg-ink/10 text-ink"><WrenchIcon size={15} /></span>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">Approval required</h3>
        <p className="text-xs leading-relaxed text-muted wrap-anywhere">{approval.description}</p>
      </div>
    </div>
    {approval.details && <Disclosure label="Tool details">
      <div className="px-1 pb-1"><DetailsBlock label="Operation details" text={approval.details} inset /></div>
    </Disclosure>}
    <div className="flex flex-wrap justify-end gap-1.5">
      <Button variant="ghost" disabled={disabled} onClick={() => onAnswer(false)}>Deny</Button>
      <Button variant="primary" data-agent-confirm={approval.description} disabled={disabled} onClick={() => onAnswer(true)}>Allow once</Button>
    </div>
  </section>;
}
