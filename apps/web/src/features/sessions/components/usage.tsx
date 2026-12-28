import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRightIcon, Button, ChevronDownIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, IconButton, Popover, PopoverContent, PopoverTitle, PopoverTrigger,
  Progress, ProgressIndicator, ProgressTrack } from '@yokai/ui';
import type { AgentUsage } from '@yokai/workbench-contract';
import { contextPercent, partNames, resetLabel, usageTone } from '../usage-left';
import type { LimitReading } from '../usage-left';
import { useLayout } from '../../../app/layout-state';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export function price({ amount, currency }: NonNullable<AgentUsage['cost']>) {
  // An agent may count in something other than money, such as credits.
  if (!/^[A-Za-z]{3}$/.test(currency)) return `${compact.format(amount)} ${currency}`;
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  return amount > 0 && amount < 0.01 ? `<${format.format(0.01)}` : format.format(amount);
}

/** One thing that runs out, by what is used or by what is left of it. Its tone follows what is used either way. */
function Measure({ name, detail, used, left = false }: { name: string; detail?: string; used: number; left?: boolean }) {
  const shown = left ? 100 - used : used;
  const word = left ? 'left' : 'used';
  const tone = usageTone(used);
  return <div className="grid gap-1">
    <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-ink">{name}</span>{detail && <span className="text-subtle">{detail}</span>}
      <span className={`ms-auto font-medium ${tone?.text ?? 'text-ink'}`}>{shown}% {word}</span></p>
    <Progress aria-label={`${name} ${word}`} value={shown} className="block min-w-0">
      <ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge">
        <ProgressIndicator className={`block h-full rounded-sm ${tone?.fill ?? 'bg-muted'}`} style={{ width: `${shown}%` }} />
      </ProgressTrack>
    </Progress>
  </div>;
}

export function LimitRows({ limits, now, left }: { limits: readonly LimitReading[]; now: number; left?: boolean }) {
  return limits.map(({ id, name, percent, resetsAt }) =>
    <Measure key={id} name={name} detail={resetsAt ? resetLabel(resetsAt, now) : undefined} used={percent} left={left} />);
}

/**
 * The whole context window as one line: what fills it by part, what the agent keeps back, and what is free. Pointing at
 * a color or its row names it. An agent that does not say what fills its context has a plain bar.
 */
export function ContextLine({ usage }: { usage: AgentUsage }) {
  const { used, size, parts, reserved = 0 } = usage;
  const [pointed, setPointed] = useState<string>();
  const chosen = useLayout((state) => state.breakdownOpen);
  const setChosen = useLayout((state) => state.setBreakdownOpen);
  const line = useRef<HTMLDivElement>(null);
  const [beside, setBeside] = useState(false);
  // Until it is chosen, it is open where the chat has made room for the card and shut where the card is over it.
  useLayoutEffect(() => {
    const body = line.current?.closest('.workspace-body');
    if (!body) return;
    // Set by the rule that moves the chat over, as the room itself is animated.
    const measure = () => setBeside(Boolean(getComputedStyle(body).getPropertyValue('--summary-beside')));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);
  const percent = contextPercent(usage);
  const detail = `${compact.format(used)} of ${compact.format(size)}`;
  if (!parts) return <Measure name="Context" detail={detail} used={percent} />;
  const rows = [
    ...parts.map(({ part, tokens }) => ({ id: part as string, name: partNames[part], tokens, color: `var(--part-${part.replace('_', '-')})` })),
    ...(reserved ? [{ id: 'reserved', name: 'Kept for compaction', tokens: reserved, color: 'var(--color-subtle)' }] : []),
    { id: 'free', name: 'Free', tokens: Math.max(0, size - used - reserved), color: 'var(--color-edge)' },
  ].filter(({ tokens }) => tokens > 0);
  const shown = rows.find(({ id }) => id === pointed);
  const faded = (id: string) => shown && shown.id !== id ? 'opacity-30' : '';
  return <Collapsible open={chosen ?? beside} onOpenChange={setChosen}>
    <CollapsibleTrigger type="button" className="group -mx-2 flex min-h-control w-[calc(100%+1rem)] items-center gap-x-2 rounded-control border-0 bg-transparent px-2 py-0 text-start text-xs font-normal text-muted hover:bg-selected">
      <span className="text-ink">Context</span>
      <span className="text-subtle">{shown ? `${shown.name} ${compact.format(shown.tokens)}` : detail}</span>
      <ChevronDownIcon size={12} className="shrink-0 text-subtle group-aria-expanded:rotate-180 motion-safe:transition-transform" />
      <span className={`ms-auto font-medium ${usageTone(percent)?.text ?? 'text-ink'}`}>{percent}% used</span>
    </CollapsibleTrigger>
    <div ref={line} role="img" aria-label={`Context: ${rows.map(({ name, tokens }) => `${name} ${compact.format(tokens)}`).join(', ')}`}
      className="flex h-2 gap-0.5 overflow-hidden rounded-sm" onPointerLeave={() => setPointed(undefined)}>
      {rows.map(({ id, tokens, color }) => <span key={id} onPointerEnter={() => setPointed(id)}
        className={`h-full min-w-[3px] basis-0 motion-safe:transition-opacity ${faded(id)}`} style={{ flexGrow: tokens, background: color }} />)}
    </div>
    <CollapsiblePanel>
      <dl aria-label="Context breakdown" className="m-0 grid pt-1" onPointerLeave={() => setPointed(undefined)}>
        {rows.map(({ id, name, tokens, color }) => <div key={id} onPointerEnter={() => setPointed(id)}
          className={`flex items-center gap-2 py-0.5 motion-safe:transition-opacity ${faded(id)}`}>
          <span aria-hidden="true" className="size-2 shrink-0 rounded-sm" style={{ background: color }} /><dt>{name}</dt>
          <dd className="m-0 ms-auto">{compact.format(tokens)}</dd></div>)}
      </dl>
    </CollapsiblePanel>
  </Collapsible>;
}

/** The composer's circle: the context that is left, so it starts full and empties. It opens what is left of everything else. */
export function UsageLeft({ usage, limits, now, onBreakdown }: {
  usage: AgentUsage;
  limits: readonly LimitReading[];
  now: number;
  /** Shows what fills the context. Absent while that is on show, or when the agent does not say. */
  onBreakdown?(): void;
}) {
  const [open, setOpen] = useState(false);
  const used = contextPercent(usage);
  const left = 100 - used;
  return <Popover presentation="auto" open={open} onOpenChange={setOpen}>
    <PopoverTrigger render={<IconButton label={`Context ${left}% left`} data-open={open || undefined}>
      <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 -rotate-90 ${usageTone(used)?.text ?? 'text-muted'}`} fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="8" cy="8" r="6" className="opacity-25" />
        {left > 0 && <circle cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${left} 100`} />}
      </svg>
    </IconButton>} />
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-72 max-w-[calc(100vw-1.5rem)] gap-2 rounded-overlay p-3 text-xs text-muted tabular-nums shadow-overlay">
      <PopoverTitle className="m-0 text-ui font-semibold text-ink">Usage left</PopoverTitle>
      <Measure name="Context" detail={`${compact.format(Math.max(0, usage.size - usage.used))} of ${compact.format(usage.size)}`} used={used} left />
      <LimitRows limits={limits} now={now} left />
      {onBreakdown && <Button className="-mx-2 -mb-1 justify-between! gap-2 px-2! text-xs hover:bg-selected" onClick={() => { setOpen(false); onBreakdown(); }}>
        Context breakdown<ArrowRightIcon size={12} /></Button>}
    </PopoverContent>
  </Popover>;
}
