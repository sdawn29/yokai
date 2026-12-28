import type { ReactNode } from 'react';
import { Button, ChevronDownIcon, CircleXIcon, ClockIcon, IconButton, InfoIcon, ListChecksIcon, MessageIcon, Spinner, SubagentsIcon, TriangleAlertIcon, WorktreeIcon, XIcon } from '@yokai/ui';
import type { AgentTurnView, AgentWork, ViewMachine } from '@yokai/workbench-contract';
import type { useModelChoices } from '../data/model-choices';
import { isActive } from './agent-work';
import { PlanSteps } from './plan-steps';

type Plan = NonNullable<AgentTurnView['plan']>;
type FactTone = 'danger' | 'caution' | 'busy' | 'history' | 'queued' | 'plan' | 'agents' | 'info' | 'worktree';

/** One thing the composer has to say. Everything it can say is one of these, so that only the most pressing shows. */
export interface Fact {
  id: string;
  tone: FactTone;
  /** Quiet words that say what the text is. */
  name?: string;
  text: string;
  /** The way on, most likely first. */
  actions?: { label: string; name?: string; run(): void }[];
  remove?: { label: string; run(): void };
  steps?: Plan;
}

const order: FactTone[] = ['danger', 'caution', 'busy', 'worktree', 'history', 'queued', 'plan', 'agents', 'info'];
const glyphs: Record<FactTone, ReactNode> = {
  danger: <CircleXIcon size={16} className="text-danger" />, caution: <TriangleAlertIcon size={16} className="text-caution" />, busy: <Spinner />,
  history: <MessageIcon size={16} className="text-subtle" />, queued: <ClockIcon size={16} className="text-subtle" />, plan: <ListChecksIcon size={16} className="text-subtle" />,
  agents: <SubagentsIcon size={16} className="text-subtle" />, worktree: <WorktreeIcon size={16} className="text-subtle" />, info: <InfoIcon size={16} className="text-info" />,
};
const bars = { pending: 'bg-selected', in_progress: 'bg-ink', completed: 'bg-muted' };
/** Your own words and the agent's are cut to one line. What went wrong is always read whole. */
const cut: FactTone[] = ['queued', 'plan', 'agents'];

/** The composer's one status line. The rest, and a plan's steps, are one press behind it. */
export function ComposerStatus({ facts, open, onOpen }: {
  facts: readonly Fact[];
  open: boolean;
  onOpen(open: boolean): void;
}) {
  const sorted = [...facts].sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
  const more = sorted.length - 1;
  const folds = more > 0 || Boolean(sorted[0]?.steps);
  const shown = open && folds ? sorted : sorted.slice(0, 1);
  return <div className="composer-status ui-squircle mb-2 max-h-64 overflow-y-auto rounded-field border border-solid border-line p-1 text-xs">
    {shown.map(({ id, tone, name, text, actions, remove, steps }, index) => {
      const line = <>
        <div role={tone === 'danger' ? 'alert' : 'status'} className="flex min-h-control min-w-0 flex-wrap items-center gap-x-2 ps-3 pe-1">
          <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{glyphs[tone]}</span>
          <p title={cut.includes(tone) ? text : undefined} className={`min-w-0 flex-1 basis-40 py-1 ${open || !cut.includes(tone) ? 'wrap-anywhere' : 'truncate'}`}>
            {name && <><span className="text-subtle">{name}</span> </>}<span>{text}</span></p>
          <span className="ms-auto flex shrink-0 items-center gap-1">
            {actions?.map((action, at) => <Button key={action.label} variant={at ? 'ghost' : 'secondary'} aria-label={action.name}
              className="min-h-6! text-xs" onClick={action.run}>{action.label}</Button>)}
            {remove && <IconButton label={remove.label} onClick={remove.run}><XIcon size={16} /></IconButton>}
            {steps && !open && <span aria-hidden="true" className="flex gap-1 px-1 @max-md:hidden">
              {steps.map(({ content, status }, step) => <span key={`${step}:${content}`} className={`h-1 w-3 rounded-sm motion-safe:transition-colors ${bars[status]}`} />)}
            </span>}
            {index === 0 && folds && <Button aria-expanded={open} aria-label={open ? 'Show less' : more > 0 ? `Show ${more} more` : 'Show steps'}
              className="gap-2 px-2! text-xs! text-muted" onClick={() => onOpen(!open)}>
              {more > 0 && !open && <span className="tabular-nums">{more} more</span>}
              <ChevronDownIcon size={12} className={`motion-safe:transition-transform ${open ? '' : 'rotate-180'}`} />
            </Button>}
          </span>
        </div>
        {steps && open && <div className="ps-7 pb-1"><PlanSteps plan={steps} running /></div>}
      </>;
      return steps ? <section key={id} aria-label="Agent plan">{line}</section> : <div key={id}>{line}</div>;
    })}
  </div>;
}

/** Why nothing can be asked of a paired Mac right now. Nothing while it is connected. */
export function machineFacts(machine?: Pick<ViewMachine, 'name' | 'state'>): Fact[] {
  if (!machine || machine.state === 'connected') return [];
  const { name, state } = machine;
  if (state === 'connecting' || state === 'reconnecting') return [{ id: 'machine', tone: 'busy',
    text: state === 'connecting' ? `Connecting to ${name}` : `Reconnecting to ${name}. The agent there keeps working.` }];
  return [{ id: 'machine', tone: 'caution', text: state === 'offline' ? `${name} is offline. Wake it, or choose another machine.`
    : state === 'removed' ? `${name} no longer allows this Mac. Pair it again in Settings.`
      : `${name} shows a different certificate. Pair it again in Settings.` }];
}

/** Agents whose models could not be listed. */
export function catalogFacts(catalogs: ReturnType<typeof useModelChoices>['catalogs']): Fact[] {
  return Object.entries(catalogs).filter(([, models]) => models.isEnabled && models.isError && !models.data && !models.isFetching)
    .map(([name, models]) => ({ id: `catalog:${name}`, tone: 'caution', text: models.error?.message ?? `${name} did not list its models.`,
      actions: [{ label: 'Retry', name: `Retry ${name} models`, run: () => { void models.refetch(); } }] }));
}

export function planFact(plan: Plan): Fact {
  const running = plan.findIndex(({ status }) => status === 'in_progress');
  const next = running >= 0 ? running : plan.findIndex(({ status }) => status === 'pending');
  const index = next >= 0 ? next : plan.length - 1;
  return { id: 'plan', tone: 'plan', name: `Step ${index + 1} of ${plan.length}`, text: plan[index]!.content, steps: plan };
}

/** Subagents and background tasks as one line, which counts the ones still going. */
export function workFact(work: readonly AgentWork[], open: () => void): Fact {
  const active = work.filter(isActive);
  const counted = active.length ? active : work;
  const noun = counted.every(({ kind }) => kind === 'shell') ? 'background task' : counted.some(({ kind }) => kind === 'shell') ? 'task' : 'subagent';
  const failed = work.filter(({ status }) => status === 'failed').length;
  const [only] = counted;
  return { id: 'work', tone: 'agents',
    text: `${counted.length === 1 ? only!.name : `${counted.length} ${noun}s`} ${active.length ? 'working' : 'finished'}${failed ? `, ${failed} failed` : ''}`,
    actions: [{ label: 'Open', name: 'Open subagents', run: open }] };
}
