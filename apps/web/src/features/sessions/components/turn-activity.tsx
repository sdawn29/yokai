import { useEffect, useState } from 'react';
import type { AgentTurn } from '@yokai/workbench-contract';
import { Button, ChevronDownIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, FileTextIcon, StatusLabel, TriangleAlertIcon, WrenchIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { CallOutcome, summarizeCalls, Timeline } from './activity-timeline';
import { DetailsBlock, Disclosure } from './tool-row';
import type { DisclosureTarget, OpenToolFile } from './tool-row';

type Approval = NonNullable<AgentTurn['approval']>;

const approvalLabels = {
  pending: 'Awaiting approval',
  approved: 'Allowed once',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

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
  <Collapsible className="-mx-2 min-w-0" open={running || Boolean(turn.activityOpen)} disabled={running}
    onOpenChange={(open) => { if (!running) setDisclosure({ kind: 'activity' }, open); }}>
    <CollapsibleTrigger className="group ui-focus-inside after:hidden flex min-h-control w-full min-w-0 flex-wrap items-center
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
          <ol className="list-inside list-decimal px-2">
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
          <h3 className="flex items-center gap-2 px-2 py-1 text-muted"><WrenchIcon size={14} />Approval decisions</h3>
          <ul>{approvals.map((approval) => <li key={approval.id}>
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
