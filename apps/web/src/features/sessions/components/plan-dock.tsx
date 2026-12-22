import { useState } from 'react';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { CheckIcon, ChevronDownIcon, Spinner } from '@yokai/ui';

type Plan = NonNullable<AgentTurnView['plan']>;

const planLabels = { pending: 'Pending', in_progress: 'In progress', completed: 'Completed' };

const bars = { pending: 'bg-selected', in_progress: 'bg-ink', completed: 'bg-muted' };

/** The running plan as one line, with every step behind it. */
export function PlanDock({ plan }: { plan: Plan }) {
  const [open, setOpen] = useState(false);
  const running = plan.findIndex(({ status }) => status === 'in_progress');
  const next = running >= 0 ? running : plan.findIndex(({ status }) => status === 'pending');
  const index = next >= 0 ? next : plan.length - 1;

  return <section aria-label="Agent plan" className="min-w-0">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start hover:bg-raised">
      <span className="shrink-0 tabular-nums text-subtle">Step {index + 1} of {plan.length}</span>
      <span key={index} className="motion-change min-w-0 truncate">{plan[index]?.content}</span>
      <span aria-hidden="true" className="ms-auto flex shrink-0 gap-1">
        {plan.map(({ content, status }, step) => <span key={`${step}:${content}`} className={`h-1 w-3 rounded-sm motion-safe:transition-colors ${bars[status]}`} />)}
      </span>
      <ChevronDownIcon size={12} className={`shrink-0 text-subtle motion-safe:transition-transform ${open ? '' : 'rotate-180'}`} />
    </button>
    {open && <div className="reveal-detail max-h-40 overflow-auto"><PlanSteps plan={plan} running /></div>}
  </section>;
}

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
