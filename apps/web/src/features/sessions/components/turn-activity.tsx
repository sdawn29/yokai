import { useState } from 'react';
import { changedFiles } from '@yokai/workbench-contract';
import type { Activity, AgentTurnView } from '@yokai/workbench-contract';
import { BrainIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, HandIcon, ListChecksIcon, Notice } from '@yokai/ui';
import { usePreferences } from '../../../app/preferences';
import { useSessionPreview } from '../preview-state';
import { usePhone, workbenchClient } from '../../../platform/client';
import type { approvalAnswers } from '../data/approval-answers';
import { summarizeCalls, tellingPhase } from '../call-groups';
import { CallOutcome, Timeline } from './activity-timeline';
import { Clock, formatDuration, isWaiting, Spirit } from './live-status';
import { PlanSteps } from './plan-steps';
import { CardLine, cardList, Chevron, DetailsBlock, detailsCard, Disclosure, LineCounts, logCard, phaseIcons, ToolLabel, ToolRow } from './tool-row';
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

/** What the closed line says a finished turn did, from the most telling thing it has. */
function describeTurn({ toolCalls, droppedToolCalls, plan, elapsedMs }: AgentTurnView, approvals: NonNullable<AgentTurnView['approval']>[]) {
  if (toolCalls?.length) return {
    Icon: phaseIcons[tellingPhase(toolCalls)],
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

/** The work between two pieces of a reply as one line, which opens an outlined card under it. */
export function TurnActivity({ sessionId, turn: source, part, first, only: alone, last, approvals, openFile }: {
  sessionId: string; turn: AgentTurnView; part: Activity; approvals: ReturnType<typeof approvalAnswers>; openFile: OpenToolFile;
  /** The turn's first line also has its plan, its other approvals and the calls it let go. */
  first: boolean;
  /** The turn's only line, so the turn's time is the time of this work. */
  only: boolean;
  /** Nothing comes after it, so while the turn runs it says what is happening now. */
  last: boolean;
}) {
  const turn = { ...source, toolCalls: part.calls, thoughts: part.thoughts, ...(!first && { plan: undefined, droppedToolCalls: undefined }),
    ...(!alone && { elapsedMs: undefined }) };
  const phone = usePhone();
  // Reasoning alone has no call to keep the state with.
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const [disclosureError, setDisclosureError] = useState<string>();
  const running = turn.status === 'running';
  const { activity } = usePreferences();
  const line = `${source.id}:${part.key}`;
  const shut = useSessionPreview((state) => state.shutWork.has(line));
  const setShut = useSessionPreview((state) => state.setShutWork);
  // The call an approval is about shows in its card until it is answered.
  const calls = turn.toolCalls.filter(({ id }) => id !== approvals.waiting);
  const { thoughts } = turn;
  const rest = first ? approvals.rest : [];
  // A running plan is in the message box.
  const plan = running ? undefined : turn.plan;
  if (!plan?.length && !calls.length && !thoughts.length && !rest.length) return null;
  // A phone's message box says what is happening now.
  if (phone && running && last && !calls.length && !rest.length) return null;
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
  // One call needs no line about it. The last one may still get company.
  if (!(running && last) && only && !another && !thoughts.length && !plan?.length && !rest.length && !turn.droppedToolCalls) return <>
    <section aria-label="Tool calls" className="-mx-2 min-w-0 text-xs">
      <ToolRow call={only} answer={answers.get(only.id)} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
    </section>
    {failure}
  </>;
  const { Icon, label } = describeTurn({ ...turn, plan, toolCalls: calls }, rest);
  const current = running && !isWaiting(turn) ? [...calls].reverse().find(({ status }) => status === 'in_progress') : undefined;
  const live = !phone && (Boolean(current) || (running && last && !isWaiting(turn) && Boolean(calls.length || thoughts.length)));
  const head = turn.toolCalls[0];
  const opened = Boolean(first ? turn.activityOpen : head ? head.lineOpen : thoughtOpen);
  const open = opened || !shut && (activity === 'open' || activity === 'running' && running);
  function setOpen(next: boolean) {
    setShut(line, !next);
    if (first) setDisclosure({ kind: 'activity' }, next);
    else if (head) setDisclosure({ kind: 'line', toolCallId: head.id }, next);
    else setThoughtOpen(next);
  }
  return <>
  <Collapsible className="-mx-2 min-w-0" open={open} onOpenChange={setOpen}>
    <CollapsibleTrigger data-turn-summary data-live={live || undefined} className="group after:hidden flex min-h-7.5 w-full min-w-0
      items-center gap-2 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-raised hover:text-ink aria-expanded:text-ink">
      {live ? <>
        <Spirit working={current && (current.kind ?? 'other')} />
        <span key={current?.id ?? 'thinking'} className="motion-change flex min-w-0 items-center">
          {/* Open, the running call has a row of its own. */}
          {current && !open ? <ToolLabel bare call={current} />
            : <span className="activity-shimmer">{current ? 'Working' : 'Thinking'}</span>}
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
      <div className={`${logCard} grid grid-cols-[minmax(0,1fr)] text-xs [&>section+section]:rule-t`}>
        {Boolean(plan?.length) && <section aria-label="Agent plan" className="min-w-0 px-1"><PlanSteps plan={plan!} /></section>}
        {Boolean(calls.length || thoughts.length) && <section className="min-w-0" aria-label={calls.length ? 'Tool calls' : 'Reasoning'}>
          {turn.droppedToolCalls && <p className="rule-b px-3 py-2 text-subtle">
            {turn.droppedToolCalls === 1 ? '1 earlier call isn’t kept.' : `${turn.droppedToolCalls} earlier calls aren’t kept.`}
          </p>}
          <Timeline streaming={running} calls={calls} thoughts={thoughts} scope={scope} openFile={openFile} setDisclosure={setDisclosure} answers={answers} />
        </section>}
        {rest.length > 0 && <section aria-label="Approval decisions" className="min-w-0">
          <ul className={cardList}>{rest.map((approval) => {
            const label = <><HandIcon size={16} className="shrink-0 text-subtle" /><span className="min-w-0 wrap-anywhere">{approval.description}</span></>;
            const answer = <span className="text-caption">{approvalLabels[approval.status]}</span>;
            return <li key={approval.id} className="min-w-0">
              {approval.details ? <Disclosure card label={label} summary={answer}>
                <div className={`px-3 py-2 ${detailsCard(true)}`}><DetailsBlock label="Operation details" text={approval.details} /></div>
              </Disclosure> : <CardLine label={label} end={answer} />}
            </li>;
          })}</ul>
        </section>}
      </div>
    </CollapsiblePanel>
  </Collapsible>
  {failure}
  </>;
}
