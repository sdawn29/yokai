import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BranchIcon, Button, ChevronDownIcon, CircleXIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, HandIcon, CornerDownLeftIcon, FolderTypeIcon, IconButton, LaptopIcon, PlusIcon, Progress, ProgressIndicator, ProgressTrack,
  ArrowRightIcon, Segments, StatusLabel, SummaryIcon, TriangleAlertIcon, XIcon,
} from '../../src';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg?inline';
import codexLogo from '../../../../apps/web/src/features/sessions/assets/codex.svg?inline';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import './style.css';

type Agent = 'claude' | 'codex';
interface Limit { name: string; percent: number; resets: string }
interface Part { name: string; tokens: number; color: string }
interface State { label: string; note: string; agent: Agent; size: number; parts: Part[]; reserved?: number; limits: Limit[]; cost?: string }

const names = { claude: 'Claude Code', codex: 'Codex' };
const models = { claude: 'Opus 5.6', codex: 'GPT-6.3 Astra' };
/** Thousands of tokens, by the names Claude Code gives them. */
const claude = (messages: number): Pick<State, 'agent' | 'size' | 'parts' | 'reserved'> => ({ agent: 'claude', size: 1000, reserved: 33, parts: [
  { name: 'Messages', tokens: messages, color: 'var(--part-messages)' }, { name: 'System tools', tokens: 21, color: 'var(--part-tools)' },
  { name: 'MCP tools', tokens: 14, color: 'var(--part-mcp)' }, { name: 'System prompt', tokens: 3, color: 'var(--part-prompt)' },
  { name: 'Memory files', tokens: 7, color: 'var(--part-memory)' }, { name: 'Skills', tokens: 3, color: 'var(--part-skills)' }] });
const weekly = (percent: number): Limit => ({ name: 'Weekly limit', percent, resets: 'Tue 12:30' });
const states = {
  normal: { label: 'Normal', ...claude(292), cost: '$0.42', note: 'Press the circle for what is left. Point at a color in the Context line, or at a row under it, to see which part it is.',
    limits: [{ name: '5-hour limit', percent: 25, resets: '17:30' }, weekly(12)] },
  filling: { label: 'Context filling', ...claude(822), cost: '$2.64', note: 'With 20% left the circle and the Context percentage turn amber, and with 5% left red. The line keeps its colors.',
    limits: [{ name: '5-hour limit', percent: 48, resets: '17:30' }, weekly(20)] },
  near: { label: 'Limit nearly used', ...claude(292), cost: '$2.18', note: 'From 80% the row turns amber and the status line says so once for each window. Dismissing it keeps it away until the limit resets.',
    limits: [{ name: '5-hour limit', percent: 87, resets: '17:30' }, weekly(41)] },
  reached: { label: 'Limit reached', ...claude(472), cost: '$3.05', note: 'Says when you can go on, and offers another agent. The draft stays.',
    limits: [{ name: '5-hour limit', percent: 100, resets: '17:30' }, weekly(58)] },
  codex: { label: 'Codex', agent: 'codex', size: 200, parts: [{ name: 'Cached input', tokens: 29, color: 'var(--part-messages)' },
    { name: 'New input', tokens: 5, color: 'var(--part-tools)' }, { name: 'Output', tokens: 2, color: 'var(--part-mcp)' }],
    note: 'Codex does not say what fills its context, only how much was cached, new or written. It reports no cost.',
    limits: [{ name: '5-hour limit', percent: 6, resets: '18:10' }, { name: 'Weekly limit', percent: 22, resets: 'Sat 09:00' }] },
  key: { label: 'API key', ...claude(292), cost: '$0.42', note: 'An API key has no plan limits, so only the context and cost show.', limits: [] },
} satisfies Record<string, State>;
type Name = keyof typeof states;

const total = ({ parts }: State) => parts.reduce((sum, { tokens }) => sum + tokens, 0);
const share = (state: State) => Math.round(total(state) / state.size * 100);
const size = (thousands: number) => thousands >= 1000 ? `${thousands / 1000}M` : `${thousands}K`;

function tone(percent: number) {
  if (percent >= 95) return { text: 'text-danger', fill: 'bg-danger', dot: 'danger' } as const;
  if (percent >= 80) return { text: 'text-caution', fill: 'bg-caution', dot: 'caution' } as const;
  return undefined;
}

function Section({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return <section aria-label={label}>
    <h3 className="flex h-6 items-center gap-2 px-2 text-caption font-semibold text-subtle"><span>{label}</span>
      {aside && <span className="ms-auto flex items-center gap-2 text-caption font-medium">{aside}</span>}</h3>
    {children}
  </section>;
}

function Bar({ name, percent }: { name: string; percent: number }) {
  return <Progress aria-label={`${name} used`} value={percent} className="block min-w-0">
    <ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge">
      <ProgressIndicator className={`block h-full rounded-sm ${tone(percent)?.fill ?? 'bg-muted'}`} style={{ width: `${percent}%` }} />
    </ProgressTrack>
  </Progress>;
}

function Measure({ name, detail, percent }: { name: string; detail: string; percent: number }) {
  return <div className="grid gap-1">
    <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-ink">{name}</span><span className="text-subtle">{detail}</span>
      <span className={`ms-auto font-medium ${tone(percent)?.text ?? 'text-ink'}`}>{percent}% used</span></p>
    <Bar name={name} percent={percent} />
  </div>;
}

/** The whole window: what fills it by part, then what is kept back, then what is free. */
function Context({ state, open, onOpen }: { state: State; open: boolean; onOpen(open: boolean): void }) {
  const [pointed, setPointed] = useState<string>();
  const percent = share(state);
  const free = state.size - total(state) - (state.reserved ?? 0);
  const rows: Part[] = [...state.parts, ...(state.reserved ? [{ name: 'Kept for compaction', tokens: state.reserved, color: 'var(--color-subtle)' }] : []),
    { name: 'Free', tokens: free, color: 'var(--color-edge)' }];
  const shown = rows.find(({ name }) => name === pointed);
  const faded = (name: string) => shown && shown.name !== name ? 'opacity-30' : '';
  return <Collapsible open={open} onOpenChange={onOpen}>
    <CollapsibleTrigger type="button" className="group -mx-2 flex min-h-control w-[calc(100%+1rem)] items-center gap-x-2 rounded-control border-0 bg-transparent px-2 py-0 text-start text-xs font-normal text-muted hover:bg-selected">
      <span className="text-ink">Context</span>
      <span className="text-subtle">{shown ? `${shown.name} ${size(shown.tokens)}` : `${size(total(state))} of ${size(state.size)}`}</span>
      <ChevronDownIcon size={12} className="shrink-0 text-subtle group-aria-expanded:rotate-180 motion-safe:transition-transform" />
      <span className={`ms-auto font-medium ${tone(percent)?.text ?? 'text-ink'}`}>{percent}% used</span>
    </CollapsibleTrigger>
    <div role="img" aria-label={`Context: ${rows.map(({ name, tokens }) => `${name} ${size(tokens)}`).join(', ')}`} className="flex h-2 gap-0.5 overflow-hidden rounded-sm"
      onPointerLeave={() => setPointed(undefined)}>
      {rows.map(({ name, tokens, color }) => <span key={name} onPointerEnter={() => setPointed(name)}
        className={`h-full min-w-[3px] basis-0 motion-safe:transition-opacity ${faded(name)}`} style={{ flexGrow: tokens, background: color }} />)}
    </div>
    <CollapsiblePanel>
      <dl aria-label="Context breakdown" className="m-0 grid pt-1" onPointerLeave={() => setPointed(undefined)}>
        {rows.map(({ name, tokens, color }) => <div key={name} onPointerEnter={() => setPointed(name)} className={`flex items-center gap-2 py-0.5 motion-safe:transition-opacity ${faded(name)}`}>
          <span aria-hidden="true" className="size-2 shrink-0 rounded-sm" style={{ background: color }} /><dt>{name}</dt>
          <dd className="m-0 ms-auto">{size(tokens)}</dd></div>)}
      </dl>
    </CollapsiblePanel>
  </Collapsible>;
}

/** What is left, so it starts full and empties. */
function Ring({ left }: { left: number }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 -rotate-90 ${tone(100 - left)?.text ?? 'text-muted'}`} fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="8" cy="8" r="6" className="opacity-25" />
    <circle cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${left} 100`} />
  </svg>;
}

const row = 'flex min-h-7 w-full min-w-0 items-center gap-2 px-2 py-1 text-ui';

function Card({ state, breakdown, onBreakdown }: { state: State; breakdown: boolean; onBreakdown(open: boolean): void }) {
  return <section id="thread-summary" aria-label="Summary" className="summary-card">
    <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain">
      <Section label="Environment" aside={<><LaptopIcon size={12} />Local</>}>
        <ul>
          <li className={row}><span className="grid size-4 place-items-center"><img src={state.agent === 'claude' ? claudeLogo : codexLogo} alt="" className={`size-3.5 object-contain ${state.agent === 'codex' ? 'logo-dark' : ''}`} /></span>
            <span className="flex-1 font-medium">{names[state.agent]}</span><span className="text-xs text-subtle">{models[state.agent]}</span></li>
          <li className={row}><span className="grid size-4 place-items-center"><FolderTypeIcon path="storefront" /></span>
            <span className="flex-1">storefront</span><span className="flex items-center gap-2 text-xs text-subtle"><BranchIcon size={12} />
              <code className="bg-transparent p-0 font-mono text-caption text-muted">main</code></span></li>
        </ul>
      </Section>
      <section aria-label="Progress" className="grid gap-2 px-2">
        <div className="flex items-center gap-2"><StatusLabel indicator="on" tint>Finished</StatusLabel>
          <span className="ms-auto text-xs text-subtle">4 of 4 done</span></div>
      </section>
      <Section label="Usage">
        <div className="grid gap-2 px-2 py-1 text-xs text-muted tabular-nums">
          <Context state={state} open={breakdown} onOpen={onBreakdown} />
          {state.limits.map(({ name, percent, resets }) => <Measure key={name} name={name} detail={`Resets ${resets}`} percent={percent} />)}
          {state.cost && <p className="flex justify-between gap-3"><span>Agent session cost</span><span>{state.cost}</span></p>}
        </div>
      </Section>
    </div>
  </section>;
}

function Status({ state, onDismiss }: { state: State; onDismiss(): void }) {
  const limit = state.limits.find(({ percent }) => percent >= 80);
  if (!limit) return null;
  const reached = limit.percent >= 100;
  const name = limit.name.toLowerCase();
  return <div className="composer-status ui-squircle mb-2 rounded-field border border-solid border-line p-1 text-xs">
    <div role={reached ? 'alert' : 'status'} className="flex min-h-control min-w-0 flex-wrap items-center gap-x-2 ps-3 pe-1">
      <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">
        {reached ? <CircleXIcon size={16} className="text-danger" /> : <TriangleAlertIcon size={16} className="text-caution" />}</span>
      <p className="min-w-0 flex-1 basis-40 py-1 wrap-anywhere">{reached ? `You have reached ${names[state.agent]}’s ${name}. It resets at ${limit.resets}.`
        : `${limit.percent}% of ${names[state.agent]}’s ${name} is used. It resets at ${limit.resets}.`}</p>
      <span className="ms-auto flex shrink-0 items-center gap-1">
        {reached ? <Button variant="secondary" className="min-h-6! text-xs">Switch agent</Button>
          : <IconButton label="Dismiss" onClick={onDismiss}><XIcon size={16} /></IconButton>}
      </span>
    </div>
  </div>;
}

/** What is left of everything that runs out, opened from the circle. Its bars empty, as the circle does. */
function Left({ state, circle, summary, onSummary }: { state: State; circle: 'context' | 'plan'; summary: boolean; onSummary(): void }) {
  const [open, setOpen] = useState(false);
  const context = 100 - share(state);
  const tightest = state.limits.reduce<Limit | undefined>((a, b) => a && a.percent >= b.percent ? a : b, undefined);
  const shown = circle === 'plan' && tightest ? { name: tightest.name, left: 100 - tightest.percent } : { name: 'Context', left: context };
  const rows = [{ name: 'Context', left: context, detail: `${size(state.size - total(state))} of ${size(state.size)}` },
    ...state.limits.map(({ name, percent, resets }) => ({ name, left: 100 - percent, detail: `Resets ${resets}` }))];
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger render={<IconButton label={`Usage left: ${shown.name} ${shown.left}%`} hint={`${shown.name} ${shown.left}% left`} data-open={open || undefined}><Ring left={shown.left} /></IconButton>} />
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-72 max-w-[calc(100vw-1.5rem)] gap-2 rounded-overlay p-3 text-xs text-muted tabular-nums shadow-overlay">
      <PopoverTitle className="m-0 text-ui font-semibold text-ink">Usage left</PopoverTitle>
      {rows.map(({ name, left, detail }) => <div key={name} className="grid gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-ink">{name}</span><span className="text-subtle">{detail}</span>
          <span className={`ms-auto font-medium ${tone(100 - left)?.text ?? 'text-ink'}`}>{left}% left</span></p>
        <Progress aria-label={`${name} left`} value={left} className="block min-w-0">
          <ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge">
            <ProgressIndicator className={`block h-full rounded-sm ${tone(100 - left)?.fill ?? 'bg-muted'}`} style={{ width: `${left}%` }} />
          </ProgressTrack>
        </Progress>
      </div>)}
      {!summary && <Button className="-mx-2 -mb-1 justify-between gap-2 px-2! text-xs hover:bg-selected" onClick={() => { setOpen(false); onSummary(); }}>
        Context breakdown<ArrowRightIcon size={12} /></Button>}
    </PopoverContent>
  </Popover>;
}

const widths = { wide: '100%', narrow: '30rem', phone: '24rem' } as const;

function Mock() {
  const from = location.hash.slice(1);
  const [name, setName] = useState<Name>(from in states ? from as Name : 'normal');
  const [width, setWidth] = useState<keyof typeof widths>('wide');
  const [light, setLight] = useState(false);
  const [open, setOpen] = useState(true);
  const [circle, setCircle] = useState<'context' | 'plan'>('context');
  const [breakdown, setBreakdown] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const state: State = states[name];
  const context = share(state);
  const worst = state.limits.reduce<Limit | undefined>((a, b) => a && a.percent >= b.percent ? a : b, undefined);
  const plan = circle === 'plan' && worst;
  // The circle speaks for one of them, so the dot is for the other.
  const other = plan ? { name: 'context', percent: context } : worst;
  const dot = open || !other ? undefined : tone(other.percent)?.dot;
  const label = dot && other ? `Summary, ${other.name.toLowerCase()} ${other.percent}% used` : 'Summary';
  return <main className="flex h-dvh flex-col bg-canvas text-ink">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-xs text-muted">
      <Segments label="State" value={name} options={(Object.keys(states) as Name[]).map((value) => ({ value, label: states[value].label }))}
        onChange={(next) => { setName(next); setDismissed(false); }} />
      <Segments<'context' | 'plan'> label="Circle shows" value={circle} options={[{ value: 'context', label: 'Context left' }, { value: 'plan', label: 'Plan left' }]} onChange={setCircle} />
      <Segments<keyof typeof widths> label="Width" value={width} options={[{ value: 'wide', label: 'Wide' }, { value: 'narrow', label: 'Narrow' }, { value: 'phone', label: 'Phone' }]}
        onChange={(next) => { setWidth(next); setBreakdown(next === 'wide'); }} />
      <Segments label="Theme" value={light ? 'light' : 'dark'} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]}
        onChange={(next) => { setLight(next === 'light'); document.documentElement.dataset.theme = next; }} />
      <p className="basis-full">{state.note}</p>
    </header>
    <div className="workspace-main mx-auto min-h-0 w-full flex-1" style={{ maxWidth: widths[width] }}>
      <div className="workspace-header">
        <h1 className="min-w-0 truncate text-ui font-semibold">Round tax per line</h1>
        <IconButton label={label} side="bottom" dot={dot} aria-expanded={open} aria-controls="thread-summary" data-open={open || undefined}
          onClick={() => setOpen(!open)}><SummaryIcon size={16} /></IconButton>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col" style={{ paddingInlineEnd: open && width === 'wide' ? '20.5rem' : undefined }}>
        <div className="conversation-column grid min-h-0 flex-1 content-start gap-4 overflow-auto py-4 text-chat">
          <p className="max-w-[80%] justify-self-end rounded-surface bg-raised px-4 py-2">Tax is off by a cent on some orders. Fix it.</p>
          <p className="text-muted">Tax was rounded once on the total. It is now rounded per line, and the tests pass.</p>
        </div>
        <div className="conversation-column shrink-0 pb-3">
          {!dismissed && <Status state={state} onDismiss={() => setDismissed(true)} />}
          <div className="ui-squircle flex items-center gap-2 rounded-overlay bg-raised p-2">
            <IconButton label="Add"><PlusIcon size={16} /></IconButton>
            <p className="min-w-0 flex-1 text-ui text-subtle">Message {names[state.agent]}</p>
            <IconButton label="Send message" disabled><CornerDownLeftIcon size={16} /></IconButton>
          </div>
          <div className="flex min-w-0 items-center gap-1 px-2 pt-1">
            <IconButton label="Access: Ask"><HandIcon size={16} /></IconButton>
            <button type="button" className="ui-chip ui-press"><BranchIcon size={16} />main</button>
            <span className="flex-1" />
            <Left state={state} circle={circle} summary={open} onSummary={() => { setOpen(true); setBreakdown(true); }} />
            <button type="button" className="ui-chip ui-press">{models[state.agent]}</button>
          </div>
        </div>
        {open && <Card state={state} breakdown={breakdown} onBreakdown={setBreakdown} />}
      </div>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
