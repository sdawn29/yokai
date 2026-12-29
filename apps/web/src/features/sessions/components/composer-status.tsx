import type { ReactNode } from 'react';
import { Button, ChevronDownIcon, CircleXIcon, ClockIcon, IconButton, InfoIcon, ListChecksIcon, MessageIcon, Spinner, Popover, PopoverContent, PopoverTitle, PopoverTrigger, SubagentsIcon, TriangleAlertIcon, UndoIcon, WorktreeIcon, XIcon } from '@yokai/ui';
import type { AgentSessionView, AgentTurnView, AgentWork, ViewMachine } from '@yokai/workbench-contract';
import type { useModelChoices } from '../data/model-choices';
import { isActive } from './agent-work';
import { PlanSteps } from './plan-steps';

type Plan = NonNullable<AgentTurnView['plan']>;
type FactTone = 'danger' | 'caution' | 'busy' | 'history' | 'queued' | 'plan' | 'agents' | 'info' | 'worktree' | 'undone';

/** One thing the composer has to say. Everything it can say is one of these, so that only the most pressing shows. */
export interface Fact {
  id: string;
  tone: FactTone;
  /** Quiet words that say what the text is. */
  name?: string;
  text: string;
  /** The way on, most likely first. */
  actions?: { label: string; name?: string; run(): void }[];
  /** What the line means in full, opened from its name. */
  details?: { label: string; title: string; rows: readonly { name: string; value: string }[] };
  remove?: { label: string; run(): void };
  steps?: Plan;
}

const order: FactTone[] = ['danger', 'caution', 'busy', 'worktree', 'undone', 'history', 'queued', 'plan', 'agents', 'info'];
const glyphs: Record<FactTone, ReactNode> = {
  danger: <CircleXIcon size={16} className="text-danger" />, caution: <TriangleAlertIcon size={16} className="text-caution" />, busy: <Spinner />,
  history: <MessageIcon size={16} className="text-subtle" />, queued: <ClockIcon size={16} className="text-subtle" />, plan: <ListChecksIcon size={16} className="text-subtle" />,
  undone: <UndoIcon size={16} className="text-subtle" />, agents: <SubagentsIcon size={16} className="text-subtle" />, worktree: <WorktreeIcon size={16} className="text-subtle" />, info: <InfoIcon size={16} className="text-info" />,
};
const bars = { pending: 'bg-selected', in_progress: 'bg-ink', completed: 'bg-muted' };
/** Your own words and the agent's are cut to one line. What went wrong is always read whole. */
const cut: FactTone[] = ['queued', 'plan', 'agents'];

function Details({ label, title, rows }: NonNullable<Fact['details']>) {
  return <Popover presentation="auto">
    <PopoverTrigger render={<Button variant="ghost" className="min-h-6! text-xs">{label}</Button>} />
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-80 max-w-[calc(100vw-1.5rem)] gap-2 rounded-overlay p-3 text-xs shadow-overlay">
      <PopoverTitle className="m-0 text-ui font-semibold text-ink">{title}</PopoverTitle>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
        {rows.map(({ name, value }) => <div key={name} className="contents"><dt className="text-ink">{name}</dt><dd className="m-0 text-end text-muted">{value}</dd></div>)}
      </dl>
    </PopoverContent>
  </Popover>;
}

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
  return <div className="composer-status max-h-64 overflow-y-auto px-2 pb-1 text-xs">
    {shown.map(({ id, tone, name, text, actions, details, remove, steps }, index) => {
      const line = <>
        <div role={tone === 'danger' ? 'alert' : 'status'} className="flex min-h-control min-w-0 flex-wrap items-center gap-x-1">
          <span aria-hidden="true" className="grid w-control shrink-0 place-items-center">{glyphs[tone]}</span>
          <p title={cut.includes(tone) ? text : undefined} className={`min-w-0 flex-1 basis-40 py-1 ${open || !cut.includes(tone) ? 'wrap-anywhere' : 'truncate'}`}>
            {name && <><span className="text-subtle">{name}</span> </>}<span>{text}</span></p>
          <span className="ms-auto flex shrink-0 items-center gap-1">
            {actions?.map((action, at) => <Button key={action.label} variant={at ? 'ghost' : 'secondary'} aria-label={action.name}
              className="min-h-6! text-xs" onClick={action.run}>{action.label}</Button>)}
            {details && <Details {...details} />}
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
        {steps && open && <div className="ps-6 pb-1"><PlanSteps plan={steps} running /></div>}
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

/** An agent new to the thread, and whether it is given the conversation. */
export function handoffFact(handoff: NonNullable<AgentSessionView['handoff']>, agent: string, { including, onInclude, onSend, onSendWithout, onCancel }: {
  including: boolean;
  onInclude(value: boolean): void;
  /** Absent while there is nothing to send. */
  onSend?(): void;
  onSendWithout?(): void;
  onCancel?(): void;
}): Fact {
  const { recent, older, shortened, state } = handoff;
  if (state === 'summarizing') return { id: 'handoff', tone: 'busy', text: `Summarizing older messages for ${agent}`,
    ...(onCancel && { actions: [{ label: 'Cancel', name: 'Cancel summarizing', run: onCancel }] }) };
  if (state === 'failed' && including) return { id: 'handoff', tone: 'danger', text: 'The older messages could not be summarized. Your message was not sent.',
    ...(onSend && onSendWithout && { actions: [{ label: 'Try again', run: onSend }, { label: 'Send without it', name: 'Send without the conversation', run: onSendWithout }] }) };
  if (!including) return { id: 'handoff', tone: 'info', text: `${agent} has not seen this conversation.`,
    actions: [{ label: 'Include it', name: 'Include this conversation', run: () => onInclude(true) }] };
  const count = (total: number) => `${total} ${total === 1 ? 'message' : 'messages'}`;
  return { id: 'handoff', tone: 'history', text: `${agent} gets this conversation with your next message.`,
    details: { label: 'What is sent', title: `Sent to ${agent}`, rows: [
      ...(recent ? [{ name: older ? `Newest ${count(recent)}` : count(recent), value: shortened ? 'As written, long ones cut short' : 'As written' }] : []),
      ...(older ? [{ name: `Older ${count(older)}`, value: 'Summarized' }] : []),
      { name: 'Attached files', value: 'Names only' }, { name: 'Commands and tool output', value: 'Left out' },
    ] }, remove: { label: 'Leave conversation out', run: () => onInclude(false) } };
}

/** What the last undo did, which the agent does not know yet. */
export function undoneFact(undone: NonNullable<AgentSessionView['undone']>, agent: string): Fact {
  const count = new Set(undone.turns.flatMap(({ paths }) => paths)).size;
  return { id: 'undone', tone: 'undone', text: `${count === 1 ? '1 file' : `${count} files`} undone. ${agent} is told with your next message.` };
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
