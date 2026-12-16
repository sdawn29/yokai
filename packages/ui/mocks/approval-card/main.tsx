import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import {
  ArrowUpIcon, Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, CommandIcon, CornerDownLeftIcon,
  FileTypeIcon, FolderIcon, GlobeIcon, ListChecksIcon, PencilIcon, PlusIcon, SegmentedControl, SegmentedControlItem, TerminalIcon,
  TextField, TriangleAlertIcon, WrenchIcon,
} from '../../src';
import './style.css';

type Design = 'today' | 'a' | 'b' | 'c';
type Kind = 'command' | 'long' | 'edit' | 'tool' | 'plan';

type Request = {
  /** What Yokai holds today. */
  description: string;
  raw: string;
  /** The question the new designs ask, in Yokai's words. */
  title: string;
  Icon: typeof TerminalIcon;
  /** The agent's own reason, when it gives one. */
  reason?: string;
  /** Every other argument that changes what runs. Never hidden behind "Full request". */
  flags?: string[];
  /** Arguments worth showing that are not risks. */
  extra?: string;
  where: string;
};

const long = `set -e
for package in packages/ui packages/workbench-contract apps/desktop apps/web; do
  echo "== $package"
  pnpm --filter "./$package" lint
  pnpm --filter "./$package" typecheck
  pnpm --filter "./$package" test --run
done
rm -rf apps/desktop/dist apps/web/dist
pnpm build`;

const commands = { command: 'pnpm --filter @yokai/desktop test --run', long };

const requests: Record<Kind, Request> = {
  command: {
    description: 'Claude Code wants to use Bash', title: 'Run this command?', Icon: TerminalIcon,
    reason: 'Run the desktop tests', extra: 'Timeout 10 min', where: '~/Repositories/yokai',
    raw: JSON.stringify({ tool: 'Bash', input: { command: commands.command, description: 'Run the desktop tests', timeout: 600000 } }, null, 2),
  },
  long: {
    description: 'Claude Code wants to use Bash', title: 'Run this command?', Icon: TerminalIcon,
    reason: 'Check every package, then rebuild', flags: ['Runs in the background', 'Outside the sandbox'], where: '~/Repositories/yokai',
    raw: JSON.stringify({ tool: 'Bash', input: { command: long, run_in_background: true, dangerouslyDisableSandbox: true } }, null, 2),
  },
  edit: {
    description: 'Claude Code wants to use Edit', title: 'Edit this file?', Icon: PencilIcon, where: '~/Repositories/yokai',
    raw: JSON.stringify({ tool: 'Edit', input: {
      file_path: '/Users/me/Repositories/yokai/apps/desktop/src/config/constants.ts',
      old_string: "export const workbenchUrl = `${workbenchOrigin}/index.html`;",
      new_string: "export const workbenchUrl = `${workbenchOrigin}/index.html`;\nexport const confirmationUrl = `${workbenchOrigin}/confirm.html`;",
    } }, null, 2),
  },
  tool: {
    description: 'Run Post review comment', title: 'Post a review comment?', Icon: WrenchIcon,
    reason: 'Extension tool from GitHub Reviews', flags: ['Writes outside this computer'], where: 'api.github.com',
    raw: JSON.stringify({ tool: 'Post review comment', input: {
      repository: 'acme/widgets', pullRequest: 128, path: 'src/queue.ts', line: 42, body: 'This retries forever when the server answers 401.',
    } }, null, 2),
  },
  plan: {
    description: 'Claude Code wants to start on this plan', title: 'Start on this plan?', Icon: ListChecksIcon, where: '~/Repositories/yokai',
    raw: '1. Move the confirm view into its own module\n2. Replace the two native dialogs\n3. Cover closing the window in the desktop tests',
  },
};

// What the app does to the JSON today: real line breaks for reading.
for (const request of Object.values(requests)) request.raw = request.raw.replace(/(?<!\\)((?:\\\\)*)\\n/g, '$1\n');

const mac = true;
const modEnter = <>{mac ? <CommandIcon size={11} /> : 'Ctrl'}<CornerDownLeftIcon size={11} /></>;
const Key = ({ children }: { children: ReactNode }) => <kbd aria-hidden="true" className="ui-keycap inline-flex! items-center gap-0.5">{children}</kbd>;

/** The exact thing being approved, readable: a command, a diff, a list of arguments or the plan. */
function Subject({ kind, flush = false }: { kind: Kind; flush?: boolean }) {
  const box = flush ? 'bg-inset' : 'rounded-field bg-inset';
  if (kind === 'command' || kind === 'long') return <div className={`min-w-0 overflow-hidden `}>
    <pre tabIndex={0} aria-label="Command"
      className="m-0 max-h-40 overflow-auto px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere">
      <span aria-hidden="true" className="text-subtle select-none">$ </span>{commands[kind]}
    </pre>
    {/* A command that does not fit says so: its last lines can be the ones that matter. */}
    {kind === 'long' && <p className="m-0 rule-t px-3 py-1 text-caption text-muted">{long.split('\n').length} lines · scroll to read all of them</p>}
  </div>;
  if (kind === 'edit') return <div className={`overflow-hidden font-mono text-xs leading-5 ${box}`}>
    <div className="flex items-center gap-2 rule-b px-3 py-1.5">
      <FileTypeIcon path="constants.ts" />
      <span className="min-w-0 truncate">constants.ts <span className="text-subtle">apps/desktop/src/config</span></span>
      <span className="ms-auto shrink-0 tabular-nums"><span className="text-positive">+1</span> <span className="text-danger">−0</span></span>
    </div>
    <div tabIndex={0} aria-label="Changes" className="max-h-40 overflow-auto py-1">
      {[
        [' ', 41, 'export const workbenchOrigin = `${workbenchScheme}://app`;'],
        [' ', 42, 'export const workbenchUrl = `${workbenchOrigin}/index.html`;'],
        ['+', 43, 'export const confirmationUrl = `${workbenchOrigin}/confirm.html`;'],
      ].map(([sign, number, text]) => <div key={number} className={`flex gap-2 px-3 ${sign === '+' ? 'bg-positive/10' : ''}`}>
        <span className="w-9 shrink-0 text-end text-subtle">{number} <span className="text-positive">{sign}</span></span>
        <code className="whitespace-pre">{text}</code>
      </div>)}
    </div>
  </div>;
  if (kind === 'tool') return <dl tabIndex={0} aria-label="Arguments"
    className={`m-0 grid max-h-40 grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 overflow-auto px-3 py-2 text-xs leading-5 ${box}`}>
    {[['Repository', 'acme/widgets'], ['Pull request', '128'], ['File', 'src/queue.ts:42'], ['Comment', 'This retries forever when the server answers 401.']]
      .map(([name, value]) => <div key={name} className="contents">
        <dt className="text-subtle">{name}</dt><dd className="m-0 font-mono wrap-anywhere">{value}</dd>
      </div>)}
  </dl>;
  return <ol tabIndex={0} aria-label="Plan" className={`m-0 max-h-48 overflow-auto py-2 ps-8 pe-3 text-ui leading-6 ${box}`}>
    <li>Move the confirm view into its own module</li><li>Replace the two native dialogs</li><li>Cover closing the window in the desktop tests</li>
  </ol>;
}

/** The request exactly as it arrived stays one press away. */
function FullRequest({ kind, footer }: { kind: Kind; footer: ReactNode }) {
  if (kind === 'plan') return <div className="flex flex-wrap items-center justify-end gap-2">{footer}</div>;
  return <Collapsible className="min-w-0">
    <div className="flex flex-wrap items-center justify-end gap-2">
      <CollapsibleTrigger className="group me-auto flex min-h-control items-center gap-1 rounded-control px-1.5 text-xs text-muted hover:bg-raised after:hidden">
        <ChevronRightIcon size={11} className="group-aria-expanded:rotate-90 motion-safe:transition-transform" />Full request
      </CollapsibleTrigger>
      {footer}
    </div>
    <CollapsiblePanel>
      <pre tabIndex={0} aria-label="Full request" className="m-0 mt-2 max-h-40 overflow-auto rounded-field bg-inset px-3 py-2 font-mono text-xs leading-5 text-muted whitespace-pre-wrap wrap-anywhere">{requests[kind].raw}</pre>
    </CollapsiblePanel>
  </Collapsible>;
}

type CardProps = { kind: Kind; answer(result: string): void };

const keys = (answer: CardProps['answer'], plan: boolean) => (event: KeyboardEvent) => {
  const allow = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
  if (!allow && event.key !== 'Escape') return;
  event.preventDefault();
  answer(allow ? (plan ? 'Plan approved' : 'Allowed once') : (plan ? 'Kept planning' : 'Denied'));
};

const Flags = ({ kind }: { kind: Kind }) => requests[kind].flags
  ? <ul aria-label="Also" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
    {requests[kind].flags.map((flag) => <li key={flag} className="rounded-md bg-caution-soft px-2 text-xs leading-5 text-caution">{flag}</li>)}
  </ul> : null;

const Agent = () => <img src={claudeLogo} alt="" className="size-3.5 shrink-0" />;

/** Buttons shared by A and B. An edit can also raise the thread to Accept edits, a level Yokai already has. */
function Actions({ kind, answer }: CardProps) {
  const plan = kind === 'plan';
  return <>
    <Button variant="ghost" onClick={() => answer(plan ? 'Kept planning' : 'Denied')}>{plan ? 'Keep planning' : 'Deny'}<Key>esc</Key></Button>
    {kind === 'edit' && <Button variant="secondary" onClick={() => answer('Allowed; thread is now Accept edits')}>Allow all edits</Button>}
    <Button variant="primary" onClick={() => answer(plan ? 'Plan approved' : 'Allowed once')}>
      {plan ? 'Approve plan' : 'Allow once'}<span aria-hidden="true" className="inline-flex items-center opacity-60">{modEnter}</span>
    </Button>
  </>;
}

/** A · the same docked card, with the request made readable. */
function CommandFirst({ kind, answer }: CardProps) {
  const request = requests[kind];
  return <section aria-label="Approval required" onKeyDown={keys(answer, kind === 'plan')} className="grid gap-2.5 rounded-surface bg-sidebar p-3">
    <div className="flex items-center gap-2">
      <TriangleAlertIcon aria-hidden="true" size={13} className="shrink-0 text-caution" />
      <h3 className="m-0 text-ui font-semibold">{request.title}</h3>
      <span className="ms-auto flex min-w-0 items-center gap-1.5 text-xs text-subtle"><Agent /><span className="truncate">{request.where}</span></span>
    </div>
    {request.reason && <p className="m-0 text-xs leading-5 text-muted">{request.reason}{request.extra && <span className="text-subtle"> · {request.extra}</span>}</p>}
    <Subject kind={kind} />
    <Flags kind={kind} />
    <FullRequest kind={kind} footer={<Actions kind={kind} answer={answer} />} />
  </section>;
}

/** B · one flat tray joined to the composer: hairlines instead of boxes, the request edge to edge. */
function Tray({ kind, answer }: CardProps) {
  const request = requests[kind];
  return <section aria-label="Approval required" onKeyDown={keys(answer, kind === 'plan')}
    className="mx-3 overflow-hidden rounded-t-field border border-b-0 border-solid border-line bg-sidebar">
    <div className="flex min-h-control items-center gap-2 rule-b px-3 py-1">
      <request.Icon aria-hidden="true" size={13} className="shrink-0 text-caution" />
      <h3 className="m-0 shrink-0 text-xs font-semibold">{request.title}</h3>
      {request.reason && <span className="min-w-0 truncate text-xs text-muted">{request.reason}{request.extra && <span className="text-subtle"> · {request.extra}</span>}</span>}
      <span className="ms-auto flex shrink-0 items-center gap-1.5 text-caption text-subtle max-sm:hidden">{kind === 'tool' ? <GlobeIcon size={11} /> : <FolderIcon size={11} />}{request.where}</span>
    </div>
    <Subject kind={kind} flush />
    {request.flags && <div className="rule-t px-3 py-1.5"><Flags kind={kind} /></div>}
    <div className="rule-t px-2 py-1.5"><FullRequest kind={kind} footer={<Actions kind={kind} answer={answer} />} /></div>
  </section>;
}

/** C · the approval takes the composer's place, so a refusal can say what to do instead. */
function InComposer({ kind, answer }: CardProps) {
  const request = requests[kind];
  const plan = kind === 'plan';
  const [note, setNote] = useState('');
  const choices: [string, string][] = [
    [plan ? 'Approve plan' : 'Allow once', plan ? 'Plan approved' : 'Allowed once'],
    ...(kind === 'edit' ? [['Allow all edits in this thread', 'Allowed; thread is now Accept edits'] as [string, string]] : []),
    [plan ? 'Keep planning' : 'Deny', plan ? 'Kept planning' : 'Denied'],
  ];
  return <section aria-label="Approval required" className="overflow-hidden rounded-surface border border-solid border-line bg-sidebar"
    onKeyDown={(event) => {
      if (event.target instanceof HTMLInputElement) return;
      const picked = choices[Number(event.key) - 1];
      if (picked) { event.preventDefault(); answer(picked[1]); return; }
      keys(answer, plan)(event);
    }}>
    <div className="flex items-center gap-2 px-3 py-2">
      <Agent />
      <h3 className="m-0 text-ui font-semibold">{request.title}</h3>
      <span className="ms-auto min-w-0 truncate text-xs text-subtle">{request.reason ?? request.where}</span>
    </div>
    <Subject kind={kind} flush />
    {request.flags && <div className="rule-t px-3 py-1.5"><Flags kind={kind} /></div>}
    <div role="group" aria-label="Answers" className="rule-t py-1">
      {choices.map(([label, result], index) => <Button key={label} onClick={() => answer(result)}
        className="ui-focus-inside group w-full justify-start! gap-2.5! rounded-none! px-3! font-normal!">
        <Key>{index + 1}</Key>{label}
        {index === 0 && <span aria-hidden="true" className="ms-auto flex items-center text-subtle">{modEnter}</span>}
      </Button>)}
    </div>
    <form className="flex items-end gap-2 rule-t p-2" onSubmit={(event) => { event.preventDefault(); if (note.trim()) answer(`Denied with: “${note.trim()}”`); }}>
      <div className="min-w-0 flex-1 [&_label]:sr-only">
        <TextField label="Deny and say what to do instead" placeholder="Or tell Claude Code what to do instead…" value={note}
          onChange={(event) => setNote(event.currentTarget.value)} />
      </div>
      <Button type="submit" variant="primary" aria-label="Deny and send" disabled={!note.trim()} className="size-main p-0!"><ArrowUpIcon size={15} /></Button>
    </form>
  </section>;
}

/** The card as it is in the app now. */
function Today({ kind, answer }: CardProps) {
  const request = requests[kind];
  const plan = kind === 'plan';
  return <section aria-label="Approval required" onKeyDown={keys(answer, plan)} className="group flex flex-col gap-2.5 rounded-field bg-caution-soft p-3">
    <div className="flex items-start gap-2">
      <TriangleAlertIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-caution" />
      <div className="min-w-0">
        <h3 className="m-0 text-ui font-semibold text-caution">{plan ? 'Claude Code has a plan' : 'Claude Code needs your approval'}</h3>
        <p className="m-0 text-xs leading-5 text-muted">{request.description}</p>
      </div>
    </div>
    <pre tabIndex={0} aria-label="Operation details" className="m-0 max-h-48 overflow-auto rounded-field bg-inset px-3 py-2 font-mono text-xs leading-5 text-muted whitespace-pre-wrap wrap-anywhere">{request.raw}</pre>
    <div className="flex flex-wrap items-center justify-end gap-2">
      <p aria-hidden="true" className="invisible m-0 me-auto flex items-center gap-1 text-caption text-muted group-focus-within:visible">
        {modEnter} {plan ? 'approve · Esc keep planning' : 'allow · Esc deny'}
      </p>
      <Button variant="secondary" onClick={() => answer(plan ? 'Kept planning' : 'Denied')}>{plan ? 'Keep planning' : 'Deny'}</Button>
      <Button variant="primary" onClick={() => answer(plan ? 'Plan approved' : 'Allowed once')}>{plan ? 'Approve plan' : 'Allow once'}</Button>
    </div>
  </section>;
}

const cards = { today: Today, a: CommandFirst, b: Tray, c: InComposer };

const notes: Record<Design, string[]> = {
  today: [
    'The request is a JSON dump, so the command or change has to be picked out of it.',
    'The title and the line under it say the same thing twice.',
    'The whole card is tinted caution, so the colour cannot point at what is risky. DESIGN.md asks for this tint today; A to C would change that rule.',
  ],
  a: [
    'Smallest change: same place, same two answers, same keys.',
    'Title asks the question; command, diff or arguments are shown as themselves. Caution is only on the icon and the warnings.',
    'Full request still shows exactly what arrived.',
  ],
  b: [
    'Flat tray joined to the composer, with hairlines instead of nested boxes, so it takes the least height.',
    'One 28 px header row holds the question, the reason and the folder.',
    'Same answers and keys as A.',
  ],
  c: [
    'The message box is off while you wait anyway, so the approval takes its place.',
    'Number keys answer. Typing sends a refusal with your instruction.',
    'Costs the most: sending an instruction with a refusal needs adapter work, not yet checked for each agent.',
  ],
};

function Composer({ waiting }: { waiting: boolean }) {
  return <div className="rounded-surface border border-solid border-line bg-sidebar p-2">
    <div className="flex items-center gap-2">
      <Button aria-label="Add" className="size-main p-0!"><PlusIcon size={16} /></Button>
      <span className="min-w-0 flex-1 truncate text-ui text-subtle">{waiting ? 'Waiting for your approval above…' : 'Message Claude Code…'}</span>
      <Button variant="secondary" disabled aria-label="Send" className="size-main p-0!"><ArrowUpIcon size={15} /></Button>
    </div>
  </div>;
}

function Choice<T extends string>({ label, value, onChange, items }: { label: string; value: T; onChange(value: T): void; items: [T, string][] }) {
  return <SegmentedControl aria-label={label} value={value} onValueChange={(next) => onChange(next as T)}>
    {items.map(([item, name]) => <SegmentedControlItem key={item} value={item} className="data-checked:bg-selected! data-checked:font-semibold">{name}</SegmentedControlItem>)}
  </SegmentedControl>;
}

function Mock() {
  const query = new URLSearchParams(location.hash.slice(1));
  const [design, setDesign] = useState<Design>((query.get('design') as Design) || 'b');
  const [kind, setKind] = useState<Kind>((query.get('kind') as Kind) || 'command');
  const [width, setWidth] = useState(query.get('width') === 'narrow' ? 'narrow' : 'wide');
  const [result, setResult] = useState('');
  const reset = <T,>(set: (value: T) => void) => (value: T) => { set(value); setResult(''); };
  const Card = cards[design];
  const takesComposer = design === 'c' && !result;
  return <main className="flex min-h-dvh flex-col gap-6 p-6">
    <header className="flex flex-wrap items-center gap-3">
      <h1 className="m-0 me-2 text-title font-semibold">Approval</h1>
      <Choice label="Design" value={design} onChange={reset<Design>(setDesign)} items={[['today', 'Today'], ['a', 'A · Readable card'], ['b', 'B · Flat tray'], ['c', 'C · In the composer']]} />
      <Choice label="Request" value={kind} onChange={reset<Kind>(setKind)} items={[['command', 'Command'], ['long', 'Long command'], ['edit', 'Edit'], ['tool', 'Tool'], ['plan', 'Plan']]} />
      <Choice label="Window" value={width} onChange={setWidth} items={[['wide', 'Wide'], ['narrow', 'Narrow']]} />
    </header>
    <ul className="m-0 grid max-w-176 gap-1 ps-4 text-xs text-muted">{notes[design].map((note) => <li key={note}>{note}</li>)}</ul>
    <div className={`mx-auto mt-auto flex w-full flex-col ${width === 'narrow' ? 'max-w-90' : 'max-w-176'}`}>
      <div className="mb-4 grid gap-3">
        <p className="m-0 justify-self-end rounded-surface bg-raised px-3 py-2 text-ui">Check the desktop app before we ship.</p>
        <p className="m-0 text-chat">I’ll make sure it still passes first.</p>
        {result && <p role="status" className="m-0 flex flex-wrap items-center gap-2 text-xs text-muted">
          {result}<Button variant="secondary" onClick={() => setResult('')}>Ask again</Button>
        </p>}
      </div>
      {!result && <div className={design === 'b' ? '' : 'mb-1.5'}><Card key={`${design}-${kind}`} kind={kind} answer={setResult} /></div>}
      {!takesComposer && <Composer waiting={!result} />}
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
