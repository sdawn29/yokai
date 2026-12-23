import { useState } from 'react';
import { changedFiles } from '@yokai/workbench-contract';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { BrainIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, HandIcon, ListChecksIcon, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import type { approvalAnswers } from '../data/approval-answers';
import { callKind, summarizeCalls } from '../call-groups';
import { CallOutcome, Timeline } from './activity-timeline';
import { Clock, formatDuration, isWaiting, Spirit, useWriting } from './live-status';
import { PlanSteps } from './plan-dock';
import { Chevron, DetailsBlock, detailsBox, Disclosure, LineCounts, thread, toolIcons, ToolLabel, ToolRow } from './tool-row';
import type { DisclosureTarget, OpenToolFile } from './tool-row';

const approvalLabels = {
  pending: 'Awaiting approval',
  approved: 'Allowed once',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

/** Shorter thinking goes without a duration. */
const timedTurnMs = 10_000;
const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

/** The most telling thing a turn did gives its line the icon. */
const telling = ['edit', 'execute', 'other', 'read', 'list', 'search'] as const;

/** What the closed line says a finished turn did, from the most telling thing it has. */
function describeTurn({ toolCalls, droppedToolCalls, plan, elapsedMs }: AgentTurnView, approvals: NonNullable<AgentTurnView['approval']>[]) {
  if (toolCalls?.length) return {
    Icon: toolIcons[telling.find((kind) => toolCalls.some((call) => callKind(call) === kind))!],
    label: summarizeCalls(toolCalls) + (droppedToolCalls ? `, and ${plural(droppedToolCalls, 'earlier call')}` : ''),
  };
  const [approval] = approvals;
  if (approval) {
    const answered = approvals.every(({ status }) => status === 'approved' || status === 'denied');
    return { Icon: HandIcon, label: approvals.length === 1 ? `${approvalLabels[approval.status]}: ${approval.description}`
      : `${answered ? 'Answered ' : ''}${approvals.length} approval requests` };
  }
  if (plan?.length) {
    const done = plan.filter(({ status }) => status === 'completed').length;
    return { Icon: ListChecksIcon, label: done && done < plan.length ? `Completed ${done} of ${plan.length} plan steps`
      : `Planned ${plan.length} ${plan.length === 1 ? 'step' : 'steps'}` };
  }
  return { Icon: BrainIcon, label: elapsedMs === undefined ? 'Thought it through'
    : elapsedMs >= timedTurnMs ? `Thought for ${formatDuration(elapsedMs)}` : 'Thought briefly' };
}

/** All the work of a turn as one line under its reply, which opens to a bare log. */
export function TurnActivity({ sessionId, turn, approvals, openFile }: {
  sessionId: string; turn: AgentTurnView; approvals: ReturnType<typeof approvalAnswers>; openFile: OpenToolFile;
}) {
  const [disclosureError, setDisclosureError] = useState<string>();
  const writing = useWriting(turn);
  const running = turn.status === 'running';
  // The call an approval is about shows in its card until it is answered.
  const calls = (turn.toolCalls ?? []).filter(({ id }) => id !== approvals.waiting);
  const thoughts = turn.thoughts ?? [];
  const { rest } = approvals;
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
  const answers = new Map([...approvals.byCall].map(([id, { status }]) => [id, approvalLabels[status]]));
  const failure = disclosureError && <Notice form="line">{disclosureError}</Notice>;
  const [only, another] = calls;
  // One call needs no line about it.
  if (!running && only && !another && !thoughts.length && !plan?.length && !rest.length && !turn.droppedToolCalls) return <>
    <section aria-label="Tool calls" className="-mx-2 min-w-0 text-xs">
      <ToolRow call={only} answer={answers.get(only.id)} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
    </section>
    {failure}
  </>;
  const { Icon, label } = describeTurn({ ...turn, plan, toolCalls: calls }, rest);
  const live = running && !isWaiting(turn) && Boolean(calls.length || thoughts.length);
  const current = live ? [...calls].reverse().find(({ status }) => status === 'in_progress') : undefined;
  return <>
  <Collapsible className="-mx-2 min-w-0" open={Boolean(turn.activityOpen)} onOpenChange={(open) => setDisclosure({ kind: 'activity' }, open)}>
    <CollapsibleTrigger data-turn-summary data-live={live || undefined} className="group after:hidden flex min-h-7.5 w-full min-w-0
      items-center gap-2 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-raised hover:text-ink aria-expanded:text-ink">
      {live ? <>
        <Spirit working={current && (current.kind ?? 'other')} />
        <span key={current?.id ?? 'thinking'} className="motion-change flex min-w-0 items-center">
          {/* Open, the running call has a row of its own. */}
          {current && !turn.activityOpen ? <ToolLabel bare call={current} />
            : <span className="activity-shimmer">{current ? 'Working' : writing ? 'Writing' : 'Thinking'}</span>}
        </span>
      </> : <>
        <Icon size={16} className="shrink-0 text-subtle" />
        <span className="motion-change min-w-0 truncate">{label}</span>
      </>}
      {/* Once the turn ends, Changed files has them. */}
      {running && <LineCounts files={changedFiles(calls)} />}
      <CallOutcome calls={calls} />
      <Chevron />
      {live && <Clock since={turn.startedAt} />}
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <div className={`${thread} grid grid-cols-[minmax(0,1fr)] text-xs`}>
        {Boolean(plan?.length) && <section aria-label="Agent plan" className="min-w-0"><PlanSteps plan={plan!} /></section>}
        {Boolean(calls.length || thoughts.length) && <section className="min-w-0" aria-label={calls.length ? 'Tool calls' : 'Reasoning'}>
          {turn.droppedToolCalls && <p className="px-2 py-1 text-subtle">
            {turn.droppedToolCalls === 1 ? '1 earlier call isn’t kept.' : `${turn.droppedToolCalls} earlier calls aren’t kept.`}
          </p>}
          <Timeline streaming={running} calls={calls} thoughts={thoughts} scope={scope} openFile={openFile} setDisclosure={setDisclosure} answers={answers} />
        </section>}
        {rest.length > 0 && <section aria-label="Approval decisions" className="min-w-0">
          <ul>{rest.map((approval) => {
            const label = <><HandIcon size={16} className="shrink-0 text-subtle" /><span className="min-w-0 wrap-anywhere">{approval.description}</span></>;
            const answer = <span className="text-caption">{approvalLabels[approval.status]}</span>;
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
  {failure}
  </>;
}
