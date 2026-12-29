// The composer. Stop is a small solid red square and Send shows the return key.
// B1: a message of several lines takes the whole width, and the buttons drop to a row of their own.
// A plan is not a permission: it opens above the message, which stays there to start it or to say what to change.
// An approval takes the box and the focus, on the box's own fill with no edge. The answers are buttons where Send was.
// Every line keeps to one grid: 8 px in from the edge, a 28 px cell for its icon, 4 px, then its words. Titles, messages and buttons are 14 px; code and quiet words are 13 px.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowUpIcon, BaseButton, Button, Card, CircleXIcon, CommandIcon, ChevronRightIcon, ClockIcon, CollapseIcon, CornerDownLeftIcon, ExpandIcon, FileTypeIcon, HandIcon, IconButton, Keycaps, LaptopIcon, ListChecksIcon,
  PaperclipIcon, PencilIcon, PlusIcon, Segments, Select, Spinner, StopIcon, Tooltip, TriangleAlertIcon, XIcon, Notice,
} from '../../src';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import './style.css';

const designs = [{ value: 'all', label: 'All' }, { value: 'b1', label: 'B1' }, { value: 'now', label: 'Today' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type View = (typeof designs)[number]['value'];
type Design = Exclude<View, 'all'>;
type Phase = 'ready' | 'sending' | 'replying' | 'stopping' | 'approval';
type Fact = { icon: ReactNode; name?: string; text: string; action?: string; remove?: string; failed?: boolean };
type Attached = { name: string; size: string; picture?: string };
type Config = { phase?: Phase; draft?: string; fact?: Fact; files?: Attached[]; plan?: boolean; drop?: boolean; blocked?: boolean; request?: Request; arrives?: boolean };
type Request = { title: string; folder?: string; command?: string; file?: string; diff?: string[]; steps?: string[]; warning?: string; full?: string };

const two = 'Checkout totals are wrong when two codes are used at once, and the second code is taken off the full price instead of the reduced one.';
const long = `${two}\n\nSteps to see it:\n1. Add any two items to the cart\n2. Apply SPRING10\n3. Apply WELCOME5\n4. Compare the total with the receipt\n\nIt should apply them in the order they were added. Keep the API as it is.\n\nAdd a test for one, two and three codes.`;
const limit = 8192;
const upTo = (length: number) => `${long}\n\n`.repeat(40).slice(0, length - 1) + '.';
const files: Attached[] = [{ name: 'checkout.png', size: '218 KB', picture: 'linear-gradient(135deg, #8fb3d9, #bfaee6)' }, { name: 'cart.png', size: '164 KB', picture: 'linear-gradient(135deg, #9abd9e, #d4b483)' },
  { name: 'totals.csv', size: '12 KB' }, { name: 'discount-codes-for-the-spring-sale.json', size: '4 KB' }];
const planFact: Fact = { icon: <ListChecksIcon size={16} className="text-subtle" />, name: 'Step 3 of 5', text: 'Validate codes at checkout' };
const requests = {
  command: { title: 'Run this command?', folder: 'storefront/api', command: 'pnpm --filter api test -- discounts', full: '{ "command": "pnpm --filter api test -- discounts", "timeout": 120000 }' },
  long: { title: 'Run this command?', folder: 'storefront/api', warning: 'Writes outside the project folder.', full: '{ "command": "for code in SPRING10 WELCOME5", "timeout": 600000 }',
    command: 'for code in SPRING10 WELCOME5 SUMMER20; do\n  curl -s "http://localhost:4000/checkout?code=$code" \\\n    | jq .total >> /tmp/checkout-totals.txt\ndone\nsort /tmp/checkout-totals.txt | uniq -c' },
  edit: { title: 'Edit this file?', file: 'api/src/checkout/total.ts', diff: ['   export function total(items: Item[], codes: Code[]) {', '-    return items.reduce((sum, item) => sum + item.price, 0);', '+    const full = items.reduce((sum, item) => sum + item.price, 0);', '+    return codes.reduce(applyCode, full);', '   }'] },
  longPlan: { title: 'Start on this plan?', steps: ['Read how checkout adds up a cart, and where the total is shown', 'Add a codes table and its migration, with an amount, an expiry date and a use limit', 'Move the discount out of the cart and into a function of its own', 'Apply codes in the order they were added, each one to the reduced price', 'Refuse a code that has expired or was used too often, and say which', 'Show each discount as its own line on the receipt', 'Return the discounts from the checkout API without changing what is there', 'Test one, two and three codes, an expired one and an empty cart', 'Update the checkout docs'] },
  plan: { title: 'Start on this plan?', steps: ['Add a codes table and its migration', 'Apply codes in the order they were added', 'Show each discount as its own line', 'Test one, two and three codes'] },
} satisfies Record<string, Request>;
const states: Record<string, Config> = {
  'Empty': {},
  'One line': { draft: 'Add discount codes to checkout' },
  'Two lines': { draft: two },
  'Long message': { draft: long },
  'Attachments': { draft: 'Match this layout', files },
  'Attachments, long message': { draft: long, files },
  'Dropping files': { draft: 'Match this layout', drop: true },
  'Plan mode': { draft: 'Add discount codes to checkout', plan: true },
  'Near the limit': { draft: upTo(limit - 312) },
  'Over the limit': { draft: upTo(limit + 48) },
  'Sending': { phase: 'sending', draft: two },
  'Replying': { phase: 'replying' },
  'Replying, with a draft': { phase: 'replying', draft: 'Then run the linter' },
  'Replying, long draft': { phase: 'replying', draft: long },
  'Following a plan': { phase: 'replying', fact: planFact },
  'Message queued': { phase: 'replying', fact: { icon: <ClockIcon size={16} className="text-subtle" />, name: 'Queued', text: 'Then run the linter and fix what it finds', action: 'Edit', remove: 'Remove queued message' } },
  'Stopping': { phase: 'stopping' },
  'Approval arrives as you type': { phase: 'replying', draft: 'Then run the lin', request: requests.command, arrives: true },
  'Approve a command': { phase: 'approval', draft: 'Then run the linter', request: requests.command },
  'Approve a long command': { phase: 'approval', request: requests.long },
  'Approve an edit': { phase: 'approval', draft: 'Then run the linter', request: requests.edit },
  'Review a plan': { phase: 'approval', request: requests.plan },
  'Review a plan, with changes': { phase: 'approval', draft: 'Allow only one code per order', request: requests.plan },
  'Review a long plan': { phase: 'approval', request: requests.longPlan },
  'Plan arrives as you type': { phase: 'replying', draft: 'Then run the lin', request: requests.plan, arrives: true },
  'Reconnecting': { blocked: true, draft: two, fact: { icon: <Spinner />, text: 'Reconnecting to Claude' } },
  'Signed out': { blocked: true, draft: two, fact: { icon: <TriangleAlertIcon size={16} className="text-caution" />, text: 'Claude is signed out.', action: 'Sign in' } },
  'File refused': { draft: 'Look at this trace', fact: { icon: <CircleXIcon size={16} className="text-danger" />, name: 'trace.zip not attached', text: 'It is over 5 MB.', failed: true } },
};

/** The first column of every line, as wide as the + button, so that all icons share its center. */
const Cell = ({ children }: { children?: ReactNode }) => <span aria-hidden="true" className="rail grid w-control shrink-0 place-items-center">{children}</span>;

function Stop({ design, stopping, onStop }: { design: Design; stopping: boolean; onStop(): void }) {
  const shared = { shortcut: stopping ? undefined : '⌘.', side: 'bottom' as const, disabled: stopping, onClick: onStop, className: 'composer-stop' };
  if (design === 'now') return <IconButton {...shared} label="Stop response" danger><StopIcon size={16} /></IconButton>;
  return <IconButton {...shared} label={stopping ? 'Stopping' : 'Stop response'}>{stopping ? <Spinner /> : <StopIcon size={12} className="fill-current text-danger" />}</IconButton>;
}

function StatusLine({ today, fact: { icon, name, text, action, remove, failed }, onEdit, onRemove }: { today: boolean; fact: Fact; onEdit(): void; onRemove(): void }) {
  const words = <p role={failed ? 'alert' : 'status'} className={`m-0 min-w-0 flex-1 ${failed ? 'wrap-anywhere' : 'truncate'}`}>{name && <span className="text-subtle">{name} </span>}{text}</p>;
  const ends = <>{action && <Button variant="secondary" className="min-h-6! text-xs" onClick={onEdit}>{action}</Button>}
    {remove && <IconButton label={remove} onClick={onRemove}><XIcon size={16} /></IconButton>}</>;
  if (!today) return <div className="composer-status flex min-h-control min-w-0 items-center gap-1 px-2 pb-1 text-xs"><Cell>{icon}</Cell>{words}{ends}</div>;
  return <div className="composer-status ui-squircle mb-2 rounded-field border border-solid border-line p-1 text-xs">
    <div className="flex min-h-control min-w-0 items-center gap-2 ps-3 pe-1"><span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{icon}</span>{words}{ends}</div>
  </div>;
}

/** Pictures and files are tiles of one height, each with its remove button in the same corner. */
function Tiles({ items, onRemove }: { items: Attached[]; onRemove(name: string): void }) {
  return <ul aria-label="Attachments" className="m-0 flex list-none flex-wrap gap-2 px-2 pt-2 pb-0">{items.map(({ name, size, picture }) => <li key={name} title={`${name} · ${size}`} className={`tile ui-squircle relative h-14 min-w-0 overflow-hidden rounded-field bg-selected ${picture ? 'w-20' : 'flex max-w-48 grow basis-36 items-center gap-2 ps-3 pe-1'}`}>
    {picture ? <span role="img" aria-label={name} className="block size-full" style={{ background: picture }} /> : <>
      <FileTypeIcon path={name} />
      <span className="grid min-w-0 flex-1 text-xs"><span className="truncate">{name}</span><span className="text-subtle">{size}</span></span></>}
    <span className={`tile-remove ${picture ? 'ui-squircle absolute end-1 top-1 rounded-control bg-panel' : 'self-start pt-1'}`}><IconButton label={`Remove ${name}`} onClick={() => onRemove(name)}><XIcon size={12} /></IconButton></span>
  </li>)}</ul>;
}

function ChipsToday({ items, onRemove }: { items: Attached[]; onRemove(name: string): void }) {
  return <ul aria-label="Attachments" className="m-0 flex list-none flex-wrap gap-2 px-4 pt-3 pb-0">{items.map(({ name, size, picture }) => picture ? <li key={name} className="relative">
    <span role="img" aria-label={name} className="block h-14 w-20 rounded-control" style={{ background: picture }} />
    <button type="button" aria-label={`Remove ${name}`} className="absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-md border-0 bg-selected p-0 text-ink" onClick={() => onRemove(name)}><XIcon size={12} /></button>
  </li> : <li key={name} className="flex h-8 max-w-64 min-w-0 items-center gap-2 rounded-control bg-selected ps-2 pe-0.5 text-xs"><FileTypeIcon path={name} /><span className="truncate">{name}</span><span className="shrink-0 text-subtle">{size}</span>
    <IconButton label={`Remove ${name}`} onClick={() => onRemove(name)}><XIcon size={12} /></IconButton></li>)}</ul>;
}

/** Whether the words need more than one line beside the buttons. It asks about that width in both layouts, so the box never flickers between them. */
function wraps(text: string, field: HTMLElement, line: HTMLElement, buttons: number) {
  if (text.includes('\n')) return true;
  const pen = document.createElement('canvas').getContext('2d')!;
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(field);
  pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  return pen.measureText(text).width > line.clientWidth - 16 - 32 - 4 - buttons - 8;
}

const lineTone: Record<string, string> = { '+': 'bg-positive/10', '-': 'bg-danger/10' };
const signTone: Record<string, string> = { '+': 'text-positive', '-': 'text-danger' };

/** What is being asked for, as itself. Its marks sit in the icon column and its text in the column of the words. */
function Requested({ request: { command, file, diff, warning } }: { request: Request }) {
  return <>
    {file && <p className="m-0 flex min-h-control min-w-0 items-center gap-1 font-mono text-xs leading-5"><Cell><FileTypeIcon path={file} /></Cell><span className="min-w-0 wrap-anywhere">{file}</span></p>}
    <div role="group" tabIndex={0} aria-label={command ? 'Command' : 'Changes'} className="-mx-2 max-h-48 min-h-0 overflow-auto font-mono text-xs leading-5">
      {command && <pre className="m-0 flex gap-1 px-2 py-1 font-[inherit]"><Cell><span className="self-start text-subtle select-none">$</span></Cell><span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{command}</span></pre>}
      {diff && <pre className="m-0 font-[inherit]">{diff.map((row) => <div key={row} className={`flex gap-1 px-2 ${lineTone[row[0]!] ?? ''}`}><Cell><span className={`self-start select-none ${signTone[row[0]!] ?? ''}`}>{row[0]}</span></Cell><span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{row.slice(3)}</span></div>)}</pre>}
    </div>
    {warning && <p role="status" className="m-0 flex min-h-control min-w-0 items-center gap-1 text-xs text-caution"><Cell><TriangleAlertIcon size={12} /></Cell><span className="min-w-0 wrap-anywhere">{warning}</span></p>}
  </>;
}

/** Today's. */
function Asked({ request: { command, file, diff, steps, warning } }: { request: Request }) {
  return <>
    {file && <p className="m-0 flex min-w-0 items-center gap-2 px-3 pb-2 font-mono text-xs"><FileTypeIcon path={file} /><span className="min-w-0 wrap-anywhere">{file}</span></p>}
    <div role="group" tabIndex={0} aria-label={command ? 'Command' : diff ? 'Changes' : 'Plan'} className="max-h-48 min-h-0 overflow-auto">
      {command && <pre className="m-0 flex gap-2 px-3 py-1 font-mono text-ui leading-5"><span aria-hidden="true" className="text-subtle select-none">$</span><span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{command}</span></pre>}
      {diff && <pre className="m-0 font-mono text-xs leading-5">{diff.map((row) => <div key={row} className={`flex px-3 ${lineTone[row[0]!] ?? ''}`}><span className={`w-4 shrink-0 select-none ${signTone[row[0]!] ?? ''}`}>{row[0]}</span><span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{row.slice(1)}</span></div>)}</pre>}
      {steps && <ol className="m-0 grid list-none gap-1 px-3 py-1 text-ui">{steps.map((step, index) => <li key={step} className="flex gap-2"><span className="w-4 shrink-0 text-center tabular-nums text-subtle">{index + 1}</span>{step}</li>)}</ol>}
    </div>
    {warning && <div className="px-3 pt-2"><Notice form="line" tone="caution">{warning}</Notice></div>}
  </>;
}

/** The first line of a plan and of an approval. The quiet words stand on the title's baseline. */
const Heading = ({ icon, title, meta, children }: { icon: ReactNode; title: string; meta?: string; children?: ReactNode }) => <div className="flex min-h-control min-w-0 items-center gap-1">
  <Cell>{icon}</Cell><div className="flex min-w-0 flex-1 items-baseline gap-2"><h3 className="m-0 text-chat font-semibold">{title}</h3>{meta && <span className="min-w-0 truncate text-xs text-subtle">{meta}</span>}</div>{children}
</div>;

/** The plan itself, to read. It asks for nothing, so it has no caution and no answer of its own. */
function PlanSteps({ steps }: { steps: string[] }) {
  const list = useRef<HTMLOListElement>(null);
  const [edges, setEdges] = useState({ above: false, below: false });
  const measure = () => { const { scrollTop, scrollHeight, clientHeight } = list.current!; setEdges({ above: scrollTop > 4, below: scrollHeight - scrollTop - clientHeight > 4 }); };
  useLayoutEffect(measure, [steps]);
  return <section aria-label="Plan" className="px-2 pt-2">
    <Heading icon={<ListChecksIcon size={16} className="text-info" />} title="Plan" meta={`${steps.length} steps`} />
    <ol ref={list} tabIndex={0} aria-label="Steps" data-above={edges.above || undefined} data-below={edges.below || undefined} onScroll={measure} className="fades m-0 grid max-h-64 list-none gap-1 overflow-auto p-0 pt-1 text-chat">
      {steps.map((step, index) => <li key={step} className="flex gap-1"><Cell><span className="self-start tabular-nums text-subtle">{index + 1}</span></Cell><span className="min-w-0 wrap-anywhere">{step}</span></li>)}</ol>
  </section>;
}

/** Answers wait for a pause of this long, so neither a key being typed nor a click meant for Send can give one. */
const pause = 600;

function Approval({ design, request, stop, kept, onAnswer }: { design: Design; request: Request; stop: ReactNode; kept: boolean; onAnswer(yes: boolean): void }) {
  const card = useRef<HTMLElement>(null);
  const asked = useId();
  const [ready, setReady] = useState(false);
  const [pressed, setPressed] = useState(0);
  const [full, setFull] = useState(false);
  const today = design === 'now';
  const plan = Boolean(request.steps);
  // The field is gone by now, so its focus is nobody's. A terminal or a file someone is typing in keeps its own.
  useLayoutEffect(() => {
    if (!today && (!document.activeElement || document.activeElement === document.body)) card.current?.focus({ preventScroll: true });
  }, [today]);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true), pause);
    return () => clearTimeout(timer);
  }, [ready, pressed]);
  const answer = (yes: boolean) => { if (ready || today) onAnswer(yes); };
  function keys(event: KeyboardEvent<HTMLElement>) {
    if (!ready && !today) { if (event.key !== 'Tab') event.preventDefault(); setPressed(pressed + 1); return; }
    if (event.repeat) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) { event.preventDefault(); answer(event.key === 'Enter'); return; }
  }
  const hint = `transition-opacity ${ready ? 'opacity-40 group-focus-within/card:opacity-100' : 'opacity-20'}`;
  const allowKeys = <span aria-hidden="true" className={`flex items-center @max-md:hidden ${hint}`}><CommandIcon size={12} /><CornerDownLeftIcon size={12} /></span>;
  const chevron = <ChevronRightIcon size={12} className={`motion-safe:transition-transform ${full ? 'rotate-90' : ''}`} />;
  const shared = { ref: card, 'aria-label': 'Approval required', tabIndex: -1, 'aria-describedby': asked, onKeyDown: keys };
  if (today) return <Card {...shared} dock label="Approval required" className="ui-focus-delegate" icon={<TriangleAlertIcon size={16} className="shrink-0 text-caution" />} title={request.title} meta={request.folder && `in ${request.folder}`} actions={stop}
    footer={<>
      <span className="me-auto flex items-center gap-1">{kept && <span className="flex min-w-0 items-center gap-2 px-1 text-xs text-subtle"><PencilIcon size={16} className="shrink-0" />Draft kept</span>}
        {request.full && <Button aria-expanded={full} className="gap-2 px-1! text-xs! font-normal text-muted" onClick={() => setFull(!full)}>{chevron}Full request</Button>}</span>
      <Button onClick={() => answer(false)}>{plan ? 'Keep planning' : 'Deny'}<Keycaps keys="Esc" className={hint} /></Button>
      {request.diff && <Button variant="secondary" onClick={() => answer(true)}>Allow all edits</Button>}
      <Button variant="primary" onClick={() => answer(true)}>{plan ? 'Approve plan' : 'Allow once'}{allowKeys}</Button>
    </>}>
    <div id={asked} className="rule-t py-1"><Asked request={request} /></div>
    {full && <pre className="rule-t m-0 max-h-32 overflow-auto px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere text-muted">{request.full}</pre>}
  </Card>;
  return <section {...shared} className="composer-box group/card ui-focus-delegate ui-squircle flex min-w-0 flex-col rounded-surface bg-raised p-2">
    <Heading icon={<TriangleAlertIcon size={16} className="text-caution" />} title={request.title} meta={request.folder && `in ${request.folder}`}>{stop}</Heading>
    <div id={asked}><Requested request={request} /></div>
    {full && <pre className="m-0 max-h-32 overflow-auto py-1 ps-8 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere text-muted">{request.full}</pre>}
    <div className="flex flex-wrap items-center gap-x-1 pt-2">
      {(request.full || kept) && <span className="flex min-w-0 items-center gap-2 @max-md:basis-full">
        {request.full && <BaseButton type="button" aria-expanded={full} className="ui-press flex min-h-control items-center gap-1 rounded-control border-0 bg-transparent p-0 pe-2 text-xs text-muted hover:bg-selected hover:text-ink" onClick={() => setFull(!full)}><Cell>{chevron}</Cell><span>Full request</span></BaseButton>}
        {kept && <span className="flex min-h-control min-w-0 items-center gap-1 text-xs text-subtle"><Cell><PencilIcon size={16} /></Cell>Draft kept</span>}
      </span>}
      <span className="flex-1" />
      <Button aria-keyshortcuts="Escape" className="enabled:hover:bg-selected!" onClick={() => answer(false)}><span>Deny</span><span aria-hidden="true" className={`text-xs font-normal @max-md:hidden ${hint}`}>Esc</span></Button>
      {request.diff && <Button variant="secondary" className="bg-selected! enabled:hover:bg-canvas!" onClick={() => answer(true)}>Allow all edits</Button>}
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" onClick={() => answer(true)}>Allow once{allowKeys}</Button>
    </div>
  </section>;
}

function Composer({ design, config, alone }: { design: Design; config: Config; alone: boolean }) {
  const [phase, setPhase] = useState<Phase>(config.phase ?? 'ready');
  const [draft, setDraft] = useState(config.draft ?? '');
  const [items, setItems] = useState(config.files ?? []);
  const [fact, setFact] = useState(config.fact);
  const [plan, setPlan] = useState(Boolean(config.plan));
  const [swapped, setSwapped] = useState(false);
  const [several, setSeveral] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [edges, setEdges] = useState({ above: false, below: false, over: false });
  const input = useRef<HTMLTextAreaElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const today = design === 'now';
  const running = phase !== 'ready' && phase !== 'sending';
  const sending = phase === 'sending';
  const stopping = phase === 'stopping';
  const left = limit - draft.length;
  const ready = Boolean(draft.trim() || items.length) && !stopping && !sending && !config.blocked && left >= 0;
  const stacked = !today && several;
  const counted = left <= limit * 0.1;
  const reviewing = phase === 'approval' && Boolean(config.request?.steps) && !today;
  const asking = phase === 'approval' && !reviewing;
  // A key or a click on its way when the plan arrives does not start it.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!reviewing) return;
    const timer = setTimeout(() => setSettled(true), pause);
    return () => { clearTimeout(timer); setSettled(false); };
  }, [reviewing]);
  const start = () => { if (settled && !draft.trim()) { input.current?.focus(); go('replying'); } };
  const go = (next: Phase) => { setSwapped(true); setPhase(next); };
  const stop = () => { if (!running || stopping) return; input.current?.focus(); go('stopping'); };
  const measure = () => {
    const field = input.current;
    if (!field || !line.current) return;
    setSeveral(wraps(draft, field, line.current, reviewing ? 128 : running ? 132 : 32));
    const { scrollHeight, scrollTop, clientHeight } = field;
    setEdges({ above: scrollTop > 4, below: scrollHeight - scrollTop - clientHeight > 4, over: scrollHeight > 192 + 4 });
  };
  const latest = useRef(measure);
  useLayoutEffect(() => { latest.current = measure; measure(); }, [draft, running, stacked, expanded, phase]);
  useEffect(() => {
    if (!line.current) return;
    const observer = new ResizeObserver(() => latest.current());
    observer.observe(line.current);
    return () => observer.disconnect();
  }, [asking]);
  // A state that is on its way holds still when chosen, so that it can be looked at.
  useEffect(() => {
    if (!swapped || (!stopping && !sending)) return;
    const timer = setTimeout(() => { if (sending) setDraft(''); setPhase(sending ? 'replying' : 'ready'); }, 1000);
    return () => clearTimeout(timer);
  }, [stopping, sending, swapped]);
  useEffect(() => {
    if (!alone) return;
    const press = (event: KeyboardEvent) => { if (event.key === '.' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); stop(); } };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });
  // What was being written waits behind the card. The cursor goes back to its end afterwards.
  const resume = useRef(false);
  useEffect(() => {
    if (!config.arrives) return;
    const focus = setTimeout(() => { if (alone) input.current?.focus(); input.current?.setSelectionRange(99, 99); }, 200);
    const arrive = setTimeout(() => setPhase((now) => now === 'replying' ? 'approval' : now), 3000);
    return () => { clearTimeout(focus); clearTimeout(arrive); };
  }, [config.arrives, alone]);
  useEffect(() => {
    if (phase === 'approval' || !resume.current) return;
    resume.current = false;
    input.current?.focus();
    input.current?.setSelectionRange(draft.length, draft.length);
  }, [phase]);
  const send = () => {
    if (!ready || (reviewing && !settled)) return;
    input.current?.focus();
    setExpanded(false);
    setItems([]);
    if (reviewing) { setDraft(''); go('replying'); } else if (running) { setFact({ ...states['Message queued']!.fact!, text: draft.trim() }); setDraft(''); } else go('sending');
  };
  const drop = (name: string) => { setItems(items.filter((item) => item.name !== name)); input.current?.focus(); };
  const button = <Stop design={design} stopping={stopping} onStop={stop} />;
  const count = counted && <span aria-label={`${draft.length} of ${limit} characters`} className={`shrink-0 px-1 text-xs tabular-nums ${stacked ? 'self-center' : ''} ${left < 0 ? 'text-danger' : 'text-caution'}`}>{left < 0 ? `${-left} over` : `${left} left`}</span>;
  return <section aria-label={`Message composer, ${designs.find(({ value }) => value === design)!.label}`} className="session-composer composer-island @container flex min-w-0 flex-col">
    {asking ? <Approval design={design} request={config.request!} stop={button} kept={Boolean(draft)} onAnswer={() => { resume.current = true; go('replying'); }} /> : <form className="flex min-w-0 flex-col" onSubmit={(event) => { event.preventDefault(); send(); }}>
      {fact && (running || config.blocked || fact.failed) && <StatusLine today={today} fact={fact.failed && !today ? { ...fact, remove: 'Dismiss' } : fact} onRemove={() => { setFact(undefined); input.current?.focus(); }} onEdit={() => { if (fact.action === 'Edit') { setDraft(fact.text); setFact(undefined); } input.current?.focus(); }} />}
      <div className="composer-box ui-squircle ui-focus-proxy relative rounded-surface bg-raised">
        {reviewing && <PlanSteps steps={config.request!.steps!} />}
        {items.length > 0 && (today ? <ChipsToday items={items} onRemove={drop} /> : <Tiles items={items} onRemove={drop} />)}
        <div ref={line} data-swapped={swapped || undefined} className={`composer-line flex min-w-0 items-end gap-x-1 gap-y-2 p-2 ${stacked ? 'flex-wrap' : ''} ${today ? '' : '[&>.composer-stop]:enabled:hover:bg-selected!'}`}>
          <span className="contents [&>button]:enabled:hover:bg-selected!"><ActionMenu label="Add" hint="Files and modes" trigger={<PlusIcon size={16} />} side="top" align="start"
            onAction={(value) => { if (value === 'plan') setPlan(!plan); else setItems(files); input.current?.focus(); }}
            items={[{ value: 'attach', label: 'Attach files', icon: <PaperclipIcon size={16} /> }, { value: 'plan', label: 'Plan mode', icon: <ListChecksIcon size={16} />, separated: true, checked: plan }]} /></span>
          {/* The same field in both layouts, so the cursor and undo survive the change. */}
          <textarea ref={input} rows={1} aria-label="Message" value={draft} placeholder={reviewing ? 'Ask for changes' : running ? 'Queue a message' : plan ? 'Describe what to plan' : 'Reply'} readOnly={sending}
            data-above={(!today && edges.above) || undefined} data-below={edges.below || undefined} data-expanded={expanded || undefined}
            className={`message ui-focus-delegate min-h-6 min-w-0 border-0 bg-transparent font-sans text-chat text-ink placeholder:text-subtle ${stacked ? '-order-1 mt-1 basis-full px-2 py-0' : `flex-1 self-center py-0 ${today ? 'px-1' : 'px-0'}`}`}
            onScroll={measure} onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (reviewing && (event.metaKey || event.ctrlKey)) start(); else send(); } }} />
          {stacked && <span className="flex-1" />}
          {stacked && count}
          {stacked && (edges.over || expanded) && <span className="contents [&>button]:enabled:hover:bg-selected!"><IconButton label={expanded ? 'Collapse message' : 'Expand message'} aria-expanded={expanded}
            onClick={() => { setExpanded(!expanded); input.current?.focus(); }}>{expanded ? <CollapseIcon size={16} /> : <ExpandIcon size={16} />}</IconButton></span>}
          {running && button}
          {reviewing && !draft.trim() && <Button type="button" variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" className="composer-send shrink-0" onClick={start}>Start<span aria-hidden="true" className="flex items-center opacity-60"><CommandIcon size={12} /><CornerDownLeftIcon size={12} /></span></Button>}
          {running && ready ? <Button type="submit" variant="primary" className={`composer-send ui-feedback shrink-0 ${today ? 'text-xs' : ''}`}>{reviewing ? 'Revise' : 'Queue'}<CornerDownLeftIcon size={12} className="key-hint opacity-60" /></Button>
            : !running && <Tooltip text="Send" shortcut="↵"><Button type="submit" aria-label="Send message" variant={ready ? 'primary' : 'secondary'} disabled={!ready}
              className="composer-send size-control shrink-0 p-0!">{sending ? <Spinner /> : today ? <ArrowUpIcon size={16} /> : <CornerDownLeftIcon size={16} />}</Button></Tooltip>}
        </div>
        {config.drop && <div className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] border border-dashed border-ink ${today ? 'bg-raised/95' : 'bg-raised'} text-ui font-medium`}><PaperclipIcon size={16} />Drop to attach</div>}
      </div>
      <div className="composer-row flex min-w-0 items-center gap-1 px-2 pt-1 text-xs text-muted">
        <Button aria-label="Access: Ask" className="size-control p-0! text-muted"><HandIcon size={16} /></Button>
        {plan && <Tooltip text="Turn off Plan mode"><BaseButton type="button" aria-label="Turn off Plan mode" className="ui-chip ui-press shrink-0 bg-info-soft! text-info!" onClick={() => { setPlan(false); input.current?.focus(); }}><span>Plan</span><XIcon size={12} /></BaseButton></Tooltip>}
        <Button className="gap-2 px-2! text-xs! text-muted"><LaptopIcon size={16} />Local</Button>
        <span className="flex-1" />
        {!stacked && count}
        <Button className="gap-2 px-2! text-xs!"><img src={claude} alt="" className="size-4" />Opus<span className="font-normal text-subtle">High</span></Button>
      </div>
    </form>}
  </section>;
}

function App() {
  const [view, setView] = useState<View>('b1');
  const [state, setState] = useState('Approval arrives as you type');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const shown = view === 'all' ? designs.filter(({ value }) => value !== 'all') : designs.filter(({ value }) => value === view);
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Composer</h1>
      <Segments label="Design" value={view} options={designs} onChange={setView} />
      <Select label="State" value={state} items={Object.keys(states).map((value) => ({ value, label: value }))} onValueChange={setState} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="min-h-0 overflow-auto p-4">
      <div className="mx-auto grid max-w-3xl min-w-0 resize-x content-start gap-8 overflow-x-auto p-2">
        {shown.map(({ value, label }) => <section key={`${value}:${state}`} className="grid min-w-0 gap-2">
          <h2 className="m-0 px-4 text-xs font-semibold text-muted">{label}</h2>
          <Composer design={value as Design} config={states[state]!} alone={shown.length === 1} />
        </section>)}
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
