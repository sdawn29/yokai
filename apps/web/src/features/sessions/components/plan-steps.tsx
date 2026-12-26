import type { AgentTurnView } from '@yokai/workbench-contract';
import { CheckIcon, Spinner } from '@yokai/ui';

type Plan = NonNullable<AgentTurnView['plan']>;

const planLabels = { pending: 'Pending', in_progress: 'In progress', completed: 'Completed' };

/** Each step as a row: done, being done, or still to do. */
export function PlanSteps({ plan, running = false }: { plan: Plan; running?: boolean }) {
  return <ol className="min-w-0">
    {plan.map(({ content, status }, step) => <li key={`${step}:${content}`} className="flex min-h-7.5 min-w-0 items-center gap-2 px-2 py-1">
      <span className="grid w-4 shrink-0 place-items-center">
        {status === 'completed' ? <CheckIcon className="plan-check text-positive" size={12} />
          : running && status === 'in_progress' ? <Spinner /> : <span aria-hidden="true" className="size-1 rounded-sm bg-subtle" />}
      </span>
      <span className={`min-w-0 wrap-anywhere ${status === 'pending' ? 'text-muted' : ''}`}>{content}</span>
      <span className="sr-only">{planLabels[status]}</span>
    </li>)}
  </ol>;
}
