import { useState } from 'react';
import { changedFiles } from '@yokai/workbench-contract';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, HandIcon, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import type { approvalAnswers } from '../data/approval-answers';
import { CallOutcome, summarizeCalls, Timeline } from './activity-timeline';
import { Clock, formatDuration, isWaiting, Spirit } from './live-status';
import { PlanSteps } from './plan-dock';
import { DetailsBlock, detailsBox, Disclosure, ToolLabel } from './tool-row';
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
const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

/** What the closed line says a finished turn did, from the most telling thing it has. */
function describeTurn({ toolCalls, droppedToolCalls, plan, elapsedMs }: AgentTurnView, approvals: NonNullable<AgentTurnView['approval']>[]) {
  const time = elapsedMs !== undefined && elapsedMs >= timedTurnMs ? formatDuration(elapsedMs) : undefined;
  if (toolCalls?.length) return { label: summarizeCalls(toolCalls) + (droppedToolCalls ? `, and ${plural(droppedToolCalls, 'earlier call')}` : ''), time };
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
  if (time) return { label: `Thought for ${time}` };
  return { label: elapsedMs === undefined ? 'Thought it through' : 'Thought briefly' };
}

/** What the agent did, as one line that opens to a bare log: no edge, no fill, everything on one icon column. */
export function TurnActivity({ sessionId, turn: source, approvals, primary, last, openFile }: {
  sessionId: string; turn: AgentTurnView; approvals: ReturnType<typeof approvalAnswers>;
  /** The first activity of the turn, which also stands for the turn's plan, approvals and time. */
  primary: boolean;
  /** Nothing comes after it, so while the turn runs it says what is happening now. */
  last: boolean;
  openFile: OpenToolFile;
}) {
  const turn = primary ? source : { ...source, plan: undefined, droppedToolCalls: undefined, elapsedMs: undefined };
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const firstCall = turn.toolCalls?.[0];
  const expanded = primary ? turn.activityOpen : firstCall ? firstCall.groupOpen : thoughtOpen;
  const [disclosureError, setDisclosureError] = useState<string>();
  const running = turn.status === 'running';
  // The call an approval is about shows in its card until it is answered.
  const calls = (turn.toolCalls ?? []).filter(({ id }) => id !== approvals.waiting);
  const thoughts = turn.thoughts ?? [];
  const rest = primary ? approvals.rest : [];
  // A running plan is in the message box.
  const plan = running ? undefined : turn.plan;
  if (!plan?.length && !calls.length && !thoughts.length && !rest.length) return null;
  const scope = { sessionId, turnId: turn.id };
  function setDisclosure(target: DisclosureTarget, open: boolean) {
    setDisclosureError(undefined);
    void workbenchClient.agents.setActivityDisclosure({ ...scope, target, open }).catch((error: unknown) => {
      setDisclosureError(error instanceof Error ? error.message : 'Could not save the Activity panel state.');
    });
  }
  const { label, time } = describeTurn({ ...turn, toolCalls: calls }, rest);
  const live = running && last && !isWaiting(turn) && Boolean(calls.length || thoughts.length);
  const current = live ? [...calls].reverse().find(({ status }) => status === 'in_progress') : undefined;
  const edits = changedFiles(calls).filter(({ added }) => added !== undefined);
  return <>
  <Collapsible className="-mx-2 min-w-0" open={Boolean(expanded)}
    onOpenChange={(open) => {
      if (primary) setDisclosure({ kind: 'activity' }, open);
      else if (firstCall) setDisclosure({ kind: 'group', toolCallId: firstCall.id }, open);
      else setThoughtOpen(open);
    }}>
    <CollapsibleTrigger data-turn-summary data-live={live || undefined} className="group after:hidden flex min-h-7.5 w-full min-w-0
      items-center gap-2 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-raised hover:text-ink">
      {live ? <>
        <Spirit working={current && (current.kind ?? 'other')} />
        <span key={current?.id ?? 'thinking'} className="motion-change flex min-w-0 items-center">
          {current ? <ToolLabel bare call={current} /> : <span className="activity-shimmer">Thinking</span>}
        </span>
      </> : <>
        <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none">
          <ChevronRightIcon size={12} />
        </span>
        <span className="motion-change min-w-0 truncate">{label}</span>
      </>}
      {edits.length > 0 && <span className="shrink-0 tabular-nums">
        <span className="text-positive">+{edits.reduce((sum, { added }) => sum + (added ?? 0), 0)}</span>{' '}
        <span className="text-danger">−{edits.reduce((sum, { removed }) => sum + (removed ?? 0), 0)}</span>
      </span>}
      <CallOutcome calls={calls} />
      {live ? <Clock since={turn.startedAt} /> : !running && time && <span className="ms-auto shrink-0 tabular-nums text-subtle">{time}</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <div className="grid grid-cols-[minmax(0,1fr)] pb-1 text-xs">
        {Boolean(plan?.length) && <section aria-label="Agent plan" className="min-w-0"><PlanSteps plan={plan!} /></section>}
        {Boolean(calls.length || thoughts.length) && <section className="min-w-0" aria-label={calls.length ? 'Tool calls' : 'Reasoning'}>
          {turn.droppedToolCalls && <p className="py-1 ps-8 pe-2 text-subtle">
            {turn.droppedToolCalls === 1 ? '1 earlier call isn’t kept.' : `${turn.droppedToolCalls} earlier calls aren’t kept.`}
          </p>}
          <Timeline streaming={running} calls={calls} thoughts={thoughts} scope={scope} openFile={openFile} setDisclosure={setDisclosure}
            answers={new Map([...approvals.byCall].map(([id, { status }]) => [id, approvalLabels[status]]))} />
        </section>}
        {rest.length > 0 && <section aria-label="Approval decisions" className="min-w-0">
          <ul>{rest.map((approval) => {
            const label = <><HandIcon size={16} className="shrink-0 text-subtle" /><span className="min-w-0 flex-1 wrap-anywhere">{approval.description}</span></>;
            const answer = approvalLabels[approval.status];
            return <li key={approval.id} className="min-w-0">
              {approval.details ? <Disclosure label={label} summary={answer}>
                <div className={`px-3 py-2 ${detailsBox}`}><DetailsBlock label="Operation details" text={approval.details} /></div>
              </Disclosure> : <div className="flex min-h-7.5 items-center gap-2 px-2 py-1 text-muted">{label}<span className="shrink-0 text-subtle">{answer}</span></div>}
            </li>;
          })}</ul>
        </section>}
      </div>
    </CollapsiblePanel>
  </Collapsible>
  {disclosureError && <Notice form="line">{disclosureError}</Notice>}
  </>;
}
