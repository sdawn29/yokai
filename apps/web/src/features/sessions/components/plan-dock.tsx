import { useState } from 'react';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { Button, CheckIcon, ChevronDownIcon } from '@yokai/ui';

type Plan = NonNullable<AgentTurnView['plan']>;

export const planLabels = { pending: 'Pending', in_progress: 'In progress', completed: 'Completed' };

const bars = { pending: 'bg-selected', in_progress: 'bg-ink', completed: 'bg-muted' };

/** The running plan as one line, with every step behind it. */
export function PlanDock({ plan }: { plan: Plan }) {
  const [open, setOpen] = useState(false);
  const running = plan.findIndex(({ status }) => status === 'in_progress');
  const next = running >= 0 ? running : plan.findIndex(({ status }) => status === 'pending');
  const index = next >= 0 ? next : plan.length - 1;

  return <section aria-label="Agent plan" className="min-w-0 rounded-field bg-panel text-xs">
    {open && <ol className="reveal-detail rule-b max-h-40 list-inside list-decimal overflow-auto px-3 py-2">
      {plan.map(({ content, status }, step) => <li key={`${step}:${content}`} className="py-0.5 wrap-anywhere">
        {status === 'completed' && <CheckIcon aria-hidden="true" className="plan-check me-1 inline text-positive" size={12} />}
        {content} <span className="text-muted">· {planLabels[status]}</span>
      </li>)}
    </ol>}
    <Button aria-expanded={open} onClick={() => setOpen(!open)} className="w-full justify-start gap-2 text-start text-xs font-normal">
      <span className="shrink-0 tabular-nums text-subtle">Step {index + 1} of {plan.length}</span>
      <span key={index} className="motion-change min-w-0 truncate">{plan[index]?.content}</span>
      <span aria-hidden="true" className="ms-auto flex shrink-0 gap-0.5">
        {plan.map(({ content, status }, step) => <span key={`${step}:${content}`} className={`h-1 w-3 rounded-sm motion-safe:transition-colors ${bars[status]}`} />)}
      </span>
      <ChevronDownIcon size={12} className={`shrink-0 motion-safe:transition-transform ${open ? '' : 'rotate-180'}`} />
    </Button>
  </section>;
}
