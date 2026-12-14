import type { AgentUsage } from '@yokai/workbench-contract';
import { Button, Tooltip } from '@yokai/ui';

const tokens = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

function price({ amount, currency }: NonNullable<AgentUsage['cost']>) {
  // An agent may count in something other than money, such as credits.
  if (!/^[A-Za-z]{3}$/.test(currency)) return `${tokens.format(amount)} ${currency}`;
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  return amount > 0 && amount < 0.01 ? `<${format.format(0.01)}` : format.format(amount);
}

/** The share of the context window in use, and what the agent says its session has cost. */
export function UsageMeter({ usage: { used, size, cost }, provider }: { usage: AgentUsage; provider: string }) {
  const percent = Math.min(100, Math.round(used / size * 100));
  const spent = cost && price(cost);
  const detail = `${tokens.format(used)} of ${tokens.format(size)} tokens in context${spent ? ` · ${spent} this agent session, by ${provider}’s count` : ''}`;
  const tone = percent >= 95 ? 'text-danger' : percent >= 80 ? 'text-caution' : 'text-subtle';
  return <Tooltip text={detail}>
    <Button variant="ghost" aria-label={`Context ${percent}% used. ${detail}`} className={`${tone} cursor-default text-caption whitespace-nowrap tabular-nums`}>
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3 -rotate-90" fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="8" cy="8" r="6" className="opacity-25" />
        <circle cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${percent} 100`} />
      </svg>
      {/* In an element of its own: beside a lone icon, a labelled trigger is squared off as an icon button. */}
      <span>{percent}%{spent ? ` · ${spent}` : ''}</span>
    </Button>
  </Tooltip>;
}
