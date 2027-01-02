import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button, CheckIcon, ChevronDownIcon, CircleXIcon, ClockIcon, IconButton, InfoIcon, ListChecksIcon, MessageIcon, Spinner, Popover, PopoverContent, PopoverTitle, PopoverTrigger, SubagentsIcon, TriangleAlertIcon, UndoIcon, WorktreeIcon, XIcon } from '@yokai/ui';
import type { AgentSessionView, AgentTurnView, AgentWork, ViewMachine } from '@yokai/workbench-contract';
import type { useModelChoices } from '../data/model-choices';
import { isActive } from './agent-work';
import { planLabels } from './plan-steps';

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

/** One line of the card: a mark, words that may wrap, and what stands beside or under them. */
function Line({ mark, end, under, children }: { mark: ReactNode; end?: ReactNode; under?: ReactNode; children: ReactNode }) {
  return <div className="status-line">
    <span aria-hidden="true" className="grid h-(--status-row) place-items-center">{mark}</span>
    {children}
    {end && <span className="flex h-control items-center gap-1 ps-1">{end}</span>}
    {under && <div className="col-start-2 col-end-[-1] flex flex-wrap gap-1 pb-1">{under}</div>}
  </div>;
}

/** The steps use the card's columns, so their marks stand under the plan's own. */
function Steps({ plan, alone }: { plan: Plan; alone: boolean }) {
  const box = useRef<HTMLOListElement>(null);
  const current = plan.findIndex(({ status }) => status === 'in_progress');
  // Only the list moves: `scrollIntoView` would also move what is around it.
  useLayoutEffect(() => {
    const step = box.current?.children[current];
    if (alone && step) box.current!.scrollTop += Math.max(0, step.getBoundingClientRect().bottom - box.current!.getBoundingClientRect().bottom);
  }, [alone, current]);
  return <ol ref={box} className={`m-0 list-none p-0 ${alone ? 'max-h-56 overflow-y-auto' : ''}`}>
    {plan.map(({ content, status }, step) => <li key={`${step}:${content}`}>
      <Line mark={status === 'completed' ? <CheckIcon size={16} className="plan-check text-positive" /> : status === 'in_progress' ? <Spinner /> : <span className="size-1 rounded-sm bg-subtle" />}>
        <p className={`status-words ${status === 'in_progress' ? 'font-medium text-ink' : 'text-muted'}`}>{content}<span className="sr-only"> {planLabels[status]}</span></p>
      </Line>
    </li>)}
  </ol>;
}

/** What the composer has to say, as a card above the box: the most pressing message, with the rest and a plan's steps one press behind it. */
export function ComposerStatus({ facts, open, onOpen }: {
  facts: readonly Fact[];
  open: boolean;
  onOpen(open: boolean): void;
}) {
  const sorted = [...facts].sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
  const more = sorted.length - 1;
  const folds = more > 0 || Boolean(sorted[0]?.steps);
  const opened = open && folds;
  const listed = opened && more > 0;
  // The button moves between the heading and the first message, and the focus goes with it.
  const toggle = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current) toggle.current?.focus();
    pressed.current = false;
  }, [opened]);
  const fold = folds && <Button ref={toggle} aria-expanded={opened} aria-label={opened ? 'Show less' : more > 0 ? `Show ${more} more` : 'Show steps'}
    className={`gap-2 text-xs! text-muted ${more > 0 && !opened ? 'px-2!' : 'w-control px-0!'}`}
    onClick={() => {
      pressed.current = true;
      onOpen(!opened);
    }}>
    {more > 0 && !opened && <span className="tabular-nums">{more} more</span>}
    <ChevronDownIcon size={12} className={`motion-safe:transition-transform ${opened ? '' : 'rotate-180'}`} />
  </Button>;
  return <div className="composer-status ui-squircle mb-2 overflow-hidden rounded-surface border border-solid border-line text-xs">
    {listed && <div className="status-row flex items-center"><span className="min-w-0 flex-1 ps-2 text-subtle tabular-nums">{sorted.length} messages</span>{fold}</div>}
    <div className={listed ? 'rule-t max-h-72 overflow-y-auto' : undefined}>
      {(opened ? sorted : sorted.slice(0, 1)).map(({ id, tone, name, text, actions = [], details, remove, steps }) => {
        const buttons = actions.map((action, at) => <Button key={action.label} variant={at ? 'ghost' : 'secondary'} aria-label={action.name}
          className="min-h-6! text-xs" onClick={action.run}>{action.label}</Button>);
        // One action fits beside the words. Several go under them, so the words keep the width.
        const beside = buttons.length < 2;
        const folding = !listed && fold;
        const end = (beside && buttons.length > 0 || details || remove || steps && !opened || folding) && <>
          {beside && buttons}
          {details && <Details {...details} />}
          {steps && !opened && <span aria-hidden="true" className="flex w-16 gap-0.5 px-1 @max-md:hidden">
            {steps.map(({ content, status }, step) => <span key={`${step}:${content}`} className={`h-1 flex-1 rounded-sm motion-safe:transition-colors ${bars[status]}`} />)}
          </span>}
          {remove && <IconButton label={remove.label} onClick={remove.run}><XIcon size={16} /></IconButton>}
          {folding}
        </>;
        const line = <>
          <div role={tone === 'danger' ? 'alert' : 'status'}>
            <Line mark={glyphs[tone]} end={end} under={!beside && buttons}>
              {steps && opened ? <p className="status-words"><span className="font-semibold">Plan</span> <span className="text-subtle tabular-nums">{steps.filter(({ status }) => status === 'completed').length} of {steps.length} done</span></p>
                : <p title={cut.includes(tone) ? text : undefined} className={`status-words ${!opened && cut.includes(tone) ? 'truncate' : ''}`}>
                  {name && <><span className="text-subtle">{name}</span> </>}<span>{text}</span></p>}
            </Line>
          </div>
          {steps && opened && <Steps plan={steps} alone={!listed} />}
        </>;
        return steps ? <section key={id} aria-label="Agent plan" className="status-row">{line}</section> : <div key={id} className="status-row">{line}</div>;
      })}
    </div>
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
