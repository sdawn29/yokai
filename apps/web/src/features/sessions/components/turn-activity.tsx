import { useState } from 'react';
import type { AgentTurn } from '@yokai/workbench-contract';
import { ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, FileTextIcon, WrenchIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { CallOutcome, summarizeCalls, Timeline } from './activity-timeline';
import { formatDuration } from './live-status';
import { planLabels } from './plan-dock';
import { DetailsBlock, Disclosure } from './tool-row';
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

export function TurnActivity({ sessionId, turn, openFile }: { sessionId: string; turn: AgentTurn; openFile: OpenToolFile }) {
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
          <h3 className="flex items-center gap-2 px-2 py-1 text-muted"><FileTextIcon size={14} />Agent plan</h3>
          <ol className="list-inside list-decimal px-2">
            {turn.plan?.map(({ content, status }, index) => <li key={`${index}:${content}`} className="py-1 wrap-anywhere">
              {content} <span className="text-muted">· {planLabels[status]}</span>
            </li>)}
          </ol>
        </section>}
        {Boolean(turn.toolCalls?.length || turn.thoughts?.length) && <section className="min-w-0" aria-label={turn.toolCalls?.length ? 'Tool calls' : 'Reasoning'}>
          <Timeline compact={running} calls={turn.toolCalls ?? []} thoughts={turn.thoughts ?? []}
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
      </div>;
  const calls = turn.toolCalls ?? [];
  return <>
  {running ? <div className="-mx-2 min-w-0">{body}</div> : <Collapsible className="-mx-2 min-w-0" open={Boolean(turn.activityOpen)}
    onOpenChange={(open) => setDisclosure({ kind: 'activity' }, open)}>
    <CollapsibleTrigger data-turn-summary className="group ui-focus-inside after:hidden flex min-h-control w-full min-w-0 flex-wrap
      items-center gap-x-2 gap-y-0.5 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-white/4">
      <span aria-hidden="true" className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none">
        <ChevronRightIcon size={14} />
      </span>
      <span>{calls.length ? summarizeCalls(calls) : 'Activity'}</span>
      <CallOutcome calls={calls} />
      {turn.elapsedMs !== undefined && turn.elapsedMs >= timedTurnMs &&
        <span className="ms-auto tabular-nums text-subtle">{formatDuration(turn.elapsedMs)}</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel>{body}</CollapsiblePanel>
  </Collapsible>}
  {disclosureError && <p role="alert" className="text-xs text-muted">{disclosureError}</p>}
  </>;
}
