import { ListChecksIcon } from '@yokai/ui';
import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentProvider } from '@yokai/workbench-contract';
import { Cell } from './approval-card';
import { MarkdownReply } from './markdown/markdown-reply';
import { useFades } from './use-fades';

/** How many steps a plan has, when it is one numbered list. */
export function stepCount(plan: string) {
  const numbers = [...plan.replace(/^(```|~~~).*?^\1/gms, '').matchAll(/^(\d+)[.)]\s/gm)].map(([, number]) => Number(number));
  return numbers.length > 1 && numbers.every((number, index) => number === index + 1) ? numbers.length : undefined;
}

/** The plan itself, open above the message, which starts it or says what to change. It asks for nothing, so it has no caution. */
export function PlanReview({ plan, provider }: { plan: string; provider: AgentProvider }) {
  const { ref, edges, measure } = useFades<HTMLDivElement>(plan);
  const steps = stepCount(plan);
  return <section aria-label="Plan" className="plan-review reveal-detail px-2 pt-2">
    <div className="flex min-h-control min-w-0 items-center gap-1">
      <Cell><ListChecksIcon size={16} className="text-info" /></Cell>
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <h3 className="m-0 text-chat font-semibold">Plan</h3>
        {steps && <span className="shrink-0 text-xs text-subtle tabular-nums">{steps} steps</span>}
        <span className="sr-only">{agentProviderNames[provider]} waits for you to start it</span>
      </div>
    </div>
    <div ref={ref} role="group" tabIndex={0} aria-label="Plan text" {...edges} onScroll={measure} className="fades max-h-64 overflow-auto ps-8 pt-1 text-chat">
      <MarkdownReply text={plan} />
    </div>
  </section>;
}
