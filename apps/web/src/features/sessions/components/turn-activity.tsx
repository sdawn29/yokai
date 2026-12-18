import { useEffect, useState } from 'react';
import { changedFiles } from '@yokai/workbench-contract';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, FileTextIcon, WrenchIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { CallOutcome, summarizeCalls, Timeline } from './activity-timeline';
import { formatDuration } from './live-status';
import { planLabels } from './plan-dock';
import { DetailsBlock, Disclosure, ToolLabel } from './tool-row';
import type { DisclosureTarget, OpenToolFile } from './tool-row';

const approvalLabels = {
  pending: 'Awaiting approval',
  approved: 'Allowed once',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

/** Shorter turns finish without a duration. */
const timedTurnMs = 10_000;

/** What the closed line says a finished turn did, from the most telling thing it has. */
function describeTurn({ toolCalls, droppedToolCalls, plan, elapsedMs, status }: AgentTurnView, approvals: NonNullable<AgentTurnView['approval']>[]) {
  const time = elapsedMs !== undefined && elapsedMs >= timedTurnMs ? formatDuration(elapsedMs) : undefined;
  if (toolCalls?.length) return { label: droppedToolCalls ? `${summarizeCalls(toolCalls)}, ${droppedToolCalls} earlier not kept` : summarizeCalls(toolCalls), time };
  const [approval] = approvals;
  if (approval) {
    const answered = approvals.every(({ status }) => status === 'approved' || status === 'denied');
    return { time, label: approvals.length === 1 ? `${approvalLabels[approval.status]}: ${approval.description}`
      : `${answered ? 'Answered ' : ''}${approvals.length} approval requests` };
  }
  if (plan?.length) {
    const done = plan.filter(({ status }) => status === 'completed').length;
    return { time, label: done && done < plan.length ? `Completed ${done} of ${plan.length} plan steps`
      : `Planned ${plan.length} ${plan.length === 1 ? 'step' : 'steps'}` };
  }
  if (status === 'running') return { label: 'Thinking' };
  if (time) return { label: `Thought for ${time}` };
  return { label: elapsedMs === undefined ? 'Thought it through' : 'Thought briefly' };
}

/** Counts up from when it mounts, which is when the agent starts thinking. */
function ThinkingFor() {
  const [start] = useState(Date.now);
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="min-w-0 truncate tabular-nums">Thinking for {formatDuration(now - start)}</span>;
}

export function TurnActivity({ sessionId, turn: source, primary, openFile }: {
  sessionId: string; turn: AgentTurnView; primary: boolean; openFile: OpenToolFile;
}) {
  const turn = primary ? source : { ...source, plan: undefined, approval: undefined, earlierApprovals: undefined,
    droppedToolCalls: undefined, elapsedMs: undefined };
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const firstCall = turn.toolCalls?.[0];
  const expanded = primary ? turn.activityOpen : firstCall ? firstCall.groupOpen : thoughtOpen;
  const [disclosureError, setDisclosureError] = useState<string>();
  const running = turn.status === 'running';
  const approvals = [...(turn.earlierApprovals ?? []), ...(turn.approval ? [turn.approval] : [])]
    .filter(({ status }) => status !== 'pending');
  if (!turn.plan?.length && !turn.toolCalls?.length && !turn.thoughts?.length && !approvals.length) return null;
  const scope = { sessionId, turnId: turn.id };
  function setDisclosure(target: DisclosureTarget, open: boolean) {
    setDisclosureError(undefined);
    void workbenchClient.agents.setActivityDisclosure({ ...scope, target, open }).catch((error: unknown) => {
      setDisclosureError(error instanceof Error ? error.message : 'Could not save the Activity panel state.');
    });
  }
  const body = <div className="grid grid-cols-[minmax(0,1fr)] gap-2 pb-1 text-xs">
        {!running && Boolean(turn.plan?.length) && <section aria-label="Agent plan">
          <h3 className="flex items-center gap-2 px-2 py-1 text-ink"><FileTextIcon size={14} />Agent plan</h3>
          <ol className="list-inside list-decimal px-2">
            {turn.plan?.map(({ content, status }, index) => <li key={`${index}:${content}`} className="py-1 wrap-anywhere">
              {content} <span className="text-muted">· {planLabels[status]}</span>
            </li>)}
          </ol>
        </section>}
        {Boolean(turn.toolCalls?.length || turn.thoughts?.length) && <section className="min-w-0" aria-label={turn.toolCalls?.length ? 'Tool calls' : 'Reasoning'}>
          {turn.droppedToolCalls && <p className="px-2 py-1 text-muted">
            {turn.droppedToolCalls === 1 ? '1 earlier call isn’t kept.' : `${turn.droppedToolCalls} earlier calls aren’t kept.`}
          </p>}
          <Timeline streaming={running} calls={turn.toolCalls ?? []} thoughts={turn.thoughts ?? []}
            scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
        </section>}
        {approvals.length > 0 && <section aria-label="Approval decisions">
          <h3 className="flex items-center gap-2 px-2 py-1 text-ink"><WrenchIcon size={14} />Approval decisions</h3>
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
      </div>;
  const calls = turn.toolCalls ?? [];
  const { label, time } = describeTurn(turn, approvals);
  const current = running ? [...calls].reverse().find(({ status }) => status === 'in_progress') ?? calls.at(-1) : undefined;
  const thought = running && !calls.some(({ status }) => status === 'in_progress') ? turn.thoughts?.at(-1) : undefined;
  const thinking = thought && thought.after === calls.at(-1)?.id;
  const total = calls.length + (turn.droppedToolCalls ?? 0);
  const edits = running ? [] : changedFiles(calls).filter(({ added }) => added !== undefined);
  return <>
  {running && !current && !turn.thoughts?.length ? <div className="-mx-2 min-w-0">{body}</div> : <Collapsible className="-mx-2 min-w-0" open={Boolean(expanded)}
    onOpenChange={(open) => {
      if (primary) setDisclosure({ kind: 'activity' }, open);
      else if (firstCall) setDisclosure({ kind: 'group', toolCallId: firstCall.id }, open);
      else setThoughtOpen(open);
    }}>
    <CollapsibleTrigger data-turn-summary className="group after:hidden flex min-h-control w-full min-w-0
      items-center gap-x-2 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-ink/4 hover:text-ink aria-expanded:text-ink">
      {thinking ? <><ThinkingFor key={calls.at(-1)?.id ?? 'start'} />{total > 0 && <span className="shrink-0 text-subtle">{total === 1 ? '1 call' : `${total} calls`}</span>}</>
        : current ? <><span key={current.id} className="motion-change flex min-w-0 items-center gap-2">
        {current.kind === 'execute' && current.status === 'in_progress' && turn.approval?.status !== 'pending' && <span aria-hidden="true" className="command-progress size-3 shrink-0 rounded-full border border-info border-t-transparent" />}
        <ToolLabel call={current} bare /></span><span className="shrink-0 text-subtle">{total === 1 ? '1 call' : `${total} calls`}</span></>
        : <span className="motion-change min-w-0 truncate">{label}</span>}
      {edits.length > 0 && <span className="shrink-0 tabular-nums">
        <span className="text-positive">+{edits.reduce((sum, { added }) => sum + (added ?? 0), 0)}</span>{' '}
        <span className="text-danger">−{edits.reduce((sum, { removed }) => sum + (removed ?? 0), 0)}</span>
      </span>}
      <CallOutcome calls={calls} />
      <span aria-hidden="true" className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none">
        <ChevronRightIcon size={12} />
      </span>
      {!running && time && <span className="ms-auto shrink-0 tabular-nums text-subtle">{time}</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel>{body}</CollapsiblePanel>
  </Collapsible>}
  {disclosureError && <p role="alert" className="text-xs text-muted">{disclosureError}</p>}
  </>;
}
