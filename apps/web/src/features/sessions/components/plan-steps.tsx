import type { AgentTurnView } from '@yokai/workbench-contract';
import { CheckIcon } from '@yokai/ui';

type Plan = NonNullable<AgentTurnView['plan']>;

export const planLabels = { pending: 'Pending', in_progress: 'In progress', completed: 'Completed' };

/** Each step as a row: done or not, once the turn has ended. */
export function PlanSteps({ plan }: { plan: Plan }) {
  return <ol className="min-w-0">
    {plan.map(({ content, status }, step) => <li key={`${step}:${content}`} className="flex min-h-7.5 min-w-0 items-center gap-2 px-2 py-1">
      <span className="grid w-4 shrink-0 place-items-center">
        {status === 'completed' ? <CheckIcon className="plan-check text-positive" size={12} /> : <span aria-hidden="true" className="size-1 rounded-sm bg-subtle" />}
      </span>
      <span className={`min-w-0 wrap-anywhere ${status === 'pending' ? 'text-muted' : ''}`}>{content}</span>
      <span className="sr-only">{planLabels[status]}</span>
    </li>)}
  </ol>;
}
