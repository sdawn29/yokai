// The project's dev server, in the Browser tab's header (design B). Page size moves into Page options. The output is a tab of its own.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, Button, CircleXIcon, CodeIcon, CopyIcon, DiffIcon, EllipsisIcon, EmptyState, FitWidthIcon, GlobeIcon, IconButton, ImageIcon, Input,
  LaptopIcon, Modal, Notice, PaneTabs, PanelRightCloseIcon, PencilIcon, PhoneIcon, PickElementIcon, PlayIcon, PlusIcon, RetryIcon, RotateIcon, Segments, ServerIcon, Spinner, StopIcon,
  SummaryIcon, TabletIcon, TerminalIcon, Textarea, TextField, TrashIcon, WindowIcon, XIcon,
} from '../../src';
import type { ActionMenuItem } from '../../src';
import './style.css';

const pick = <const T extends Record<string, string>>(names: T) => Object.entries(names).map(([value, label]) => ({ value: value as keyof T & string, label }));
const views = pick({ thread: 'Thread', settings: 'Settings' });
const states = pick({ unset: 'Not set up', stopped: 'Stopped', starting: 'Starting', running: 'Running', failed: 'Failed' });
const places = pick({ local: 'Local', worktree: 'Worktree' });
const themes = pick({ dark: 'Dark', light: 'Light' });
type State = (typeof states)[number]['value'];
type Place = (typeof places)[number]['value'];
type Tab = 'page' | 'output' | 'changes';

// In Local there is no $PORT, so the project's usual one is named.
const usual = 'pnpm dev --port ${PORT:-5173}';
const portOf = (place: Place) => place === 'local' ? 5173 : 53418;

interface Dev {
  state: State; place: Place; command: string;
  start(): void; stop(): void; openPage(): void; showOutput(): void; edit(): void;
}

const words: Record<State, string> = { unset: 'not set up', stopped: 'stopped', starting: 'starting', running: 'running', failed: 'failed' };

/** What the server is doing, and everything to do about it, in one button. */
function ServerMenu({ dev }: { dev: Dev }) {
  const { state, place, command } = dev;
  const up = state === 'running' || state === 'starting';
  const items: ActionMenuItem[] = state === 'unset' ? [{ value: 'edit', label: 'Set up dev server', icon: <PencilIcon size={16} /> }] : [
    ...(up ? [{ value: 'open', label: 'Open page', detail: state === 'running' ? `localhost:${portOf(place)}` : 'Waiting for its address', icon: <GlobeIcon size={16} />, disabled: state !== 'running' }]
      : [{ value: 'start', label: state === 'failed' ? 'Start again' : 'Start', detail: command, icon: <PlayIcon size={16} /> }]),
    { value: 'output', label: 'Show output', icon: <TerminalIcon size={16} />, disabled: state === 'stopped' },
    ...(up ? [{ value: 'start', label: 'Restart', icon: <RetryIcon size={16} />, separated: true },
      { value: 'stop', label: 'Stop', ...(place === 'local' && { detail: 'Also used by 1 other thread' }), icon: <StopIcon size={16} /> }]
      : [{ value: 'edit', label: 'Edit command', icon: <PencilIcon size={16} />, separated: true }]),
  ];
  const run = { open: dev.openPage, start: dev.start, stop: dev.stop, output: dev.showOutput, edit: dev.edit };
  return <ActionMenu label="Dev server" hint={`Dev server: ${words[state]}`} items={items} onAction={(value) => run[value as keyof typeof run]()}
    trigger={state === 'running' ? <span className="flex items-center gap-1"><ServerIcon size={16} className="text-positive" /><span className="text-xs text-ink tabular-nums">{portOf(place)}</span></span>
      : state === 'starting' ? <span className="flex items-center gap-1"><Spinner /><span className="text-xs">Starting</span></span>
      : state === 'failed' ? <span className="flex items-center gap-1"><CircleXIcon size={16} className="text-danger" /><span className="text-xs text-danger">Failed</span></span>
      : <ServerIcon size={16} />} />;
}

const sizes = {
  fit: { label: 'Fit to pane', icon: <FitWidthIcon size={16} />, width: 0, height: 0 },
  phone: { label: 'Phone', icon: <PhoneIcon size={16} />, width: 390, height: 844 },
  tablet: { label: 'Tablet', icon: <TabletIcon size={16} />, width: 820, height: 1180 },
  desktop: { label: 'Desktop', icon: <WindowIcon size={16} />, width: 1440, height: 900 },
};
type Size = keyof typeof sizes;

function WebPage({ dev }: { dev: Dev }) {
  const [size, setSize] = useState<Size>('fit');
  const [turned, setTurned] = useState(false);
  const turns = size === 'phone' || size === 'tablet';
  const { width, height } = sizes[size];
  const [across, down] = turned && turns ? [height, width] : [width, height];
  const running = dev.state === 'running';
  const start = <Button variant="secondary" onClick={dev.state === 'unset' ? dev.edit : dev.start}>{dev.state === 'unset' ? 'Set up dev server' : dev.state === 'failed' ? 'Start again' : 'Start dev server'}</Button>;
  return <section aria-label="Web page" className="@container flex h-full min-w-0 flex-col">
    <div className="rule-b flex min-h-10 shrink-0 flex-wrap items-center gap-1 px-2 py-1">
      <span className="flex shrink-0">
        <IconButton label="Back" side="bottom" disabled><ArrowLeftIcon size={16} /></IconButton>
        <IconButton label="Forward" side="bottom" disabled><ArrowRightIcon size={16} /></IconButton>
        <IconButton label="Reload" side="bottom"><RetryIcon size={16} /></IconButton>
      </span>
      <form className="relative min-w-0 flex-1 @max-sm:order-last @max-sm:basis-full" onSubmit={(event) => event.preventDefault()}>
        <LaptopIcon size={16} className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
        <Input key={dev.place} aria-label="Address" defaultValue={`localhost:${portOf(dev.place)}`} className="ui-input h-7 min-h-7 w-full min-w-0 truncate rounded-control ps-8 pe-2 text-xs" />
      </form>
      <span className="flex shrink-0 gap-1 @max-sm:ms-auto">
        <IconButton label="Pick an element" side="bottom" disabled={!running}><PickElementIcon size={16} /></IconButton>
        <ServerMenu dev={dev} />
        <ActionMenu label="Page options" trigger={<EllipsisIcon size={16} />} items={[
          { value: 'size', label: 'Page size', icon: <FitWidthIcon size={16} />, disabled: !running,
            choices: { value: size, onChoose: (value) => setSize(value as Size), options: (Object.keys(sizes) as Size[]).map((value) => ({ value, label: sizes[value].label, icon: sizes[value].icon, tone: 'neutral' })) } },
          { value: 'turn', label: 'Rotate', icon: <RotateIcon size={16} />, disabled: !running || !turns },
          { value: 'picture', label: 'Add picture to message', icon: <ImageIcon size={16} />, separated: true, disabled: !running },
          { value: 'copy', label: 'Copy address', icon: <CopyIcon size={16} /> },
          { value: 'external', label: 'Open in default browser', icon: <GlobeIcon size={16} /> },
          { value: 'tools', label: 'Developer tools', icon: <CodeIcon size={16} />, disabled: !running },
          { value: 'clear', label: 'Clear browsing data', icon: <TrashIcon size={16} />, separated: true, danger: true },
        ]} onAction={(value) => { if (value === 'turn') setTurned(!turned); }} />
      </span>
    </div>
    <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-inset">
      {running ? <div className="site mx-auto w-full" style={size === 'fit' ? undefined : { maxWidth: across, minHeight: 0, maxHeight: '100%', aspectRatio: `${across} / ${down}` }}><h2>Checkout</h2><p><span>Canvas bag</span><span>$48.00</span></p><p><span>Enamel mug</span><span>$16.00</span></p><p><strong>Total</strong><strong>$64.00</strong></p></div>
        : dev.state === 'starting' ? <EmptyState icon={<Spinner />} title="Starting the dev server" description="The page opens when it is ready." />
        : <EmptyState icon={<ServerIcon size={16} />} title={dev.state === 'failed' ? 'The dev server failed' : dev.state === 'unset' ? 'Nothing is running here' : 'The dev server is stopped'}
          description={dev.state === 'failed' ? 'It ended with code 1.' : dev.state === 'unset' ? 'Add the command that starts this project.' : dev.command}
          action={<span className="flex flex-wrap justify-center gap-2">{dev.state === 'failed' && <Button variant="secondary" onClick={dev.showOutput}>Show output</Button>}{start}</span>} />}
    </div>
  </section>;
}

function Output({ dev }: { dev: Dev }) {
  const { state, command } = dev;
  const port = portOf(dev.place);
  return <section aria-label="Dev server output" className="flex h-full min-w-0 flex-col">
    <pre tabIndex={0} className="m-0 min-h-0 flex-1 overflow-auto p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
      <span className="text-subtle">$ </span>{command}{'\n\n> storefront@0.4.0 dev\n> vite\n'}
      {state === 'running' && <>{'\n  VITE  ready in 412 ms\n\n  Local:   '}<button type="button" className="border-0 bg-transparent p-0 font-mono text-link hover:underline" onClick={dev.openPage}>{`http://localhost:${port}/`}</button>{'\n'}</>}
      {state === 'failed' && <span className="text-danger">{'\nerror when starting dev server:\nError: Cannot find module \'./theme\'\n  at vite.config.ts:3:22\n'}</span>}
    </pre>
    {(state === 'failed' || state === 'stopped') && <Notice form="strip" tone={state === 'failed' ? 'danger' : 'info'}
      actions={<Button variant="secondary" onClick={dev.start}><PlayIcon size={16} />{state === 'failed' ? 'Start again' : 'Start'}</Button>}>
      {state === 'failed' ? 'The dev server ended with code 1.' : 'The dev server is stopped.'}</Notice>}
  </section>;
}

function Chat({ state }: { state: State }) {
  return <section aria-label="Conversation" className="flex h-full min-w-0 flex-col">
    <header className="rule-b flex h-toolbar shrink-0 items-center gap-1 px-4">
      <span className="min-w-0 flex-1 truncate text-ui font-semibold">Checkout layout</span>
      <ActionMenu label="Run an action" trigger={<PlayIcon size={16} />} items={[{ value: 'test', label: 'Test', detail: 'pnpm test' }, { value: 'seed', label: 'Seed data', detail: 'pnpm db:seed' }]} onAction={() => {}} />
      <IconButton label="Thread actions" side="bottom"><EllipsisIcon size={16} /></IconButton>
      <IconButton label="Summary" side="bottom"><SummaryIcon size={16} /></IconButton>
    </header>
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4">
      <p className="conversation-message justify-self-end">Move the total under the items.</p>
      <p className="text-chat">{state === 'failed' ? 'The dev server failed after my change: vite.config.ts imports ./theme, which I moved. I’ll fix the import and start it again.' : 'Done. The total now sits under the items on the checkout page.'}</p>
    </div>
    <div className="shrink-0 p-3"><div className="flex items-end gap-2 rounded-surface bg-raised p-2 ps-4">
      <textarea aria-label="Message" rows={1} placeholder="Reply" className="min-w-0 flex-1 resize-none border-0 bg-transparent p-0 py-1 text-ui text-ink outline-none placeholder:text-subtle" />
      <IconButton label="Send message"><ArrowUpIcon size={16} /></IconButton></div></div>
  </section>;
}

function Part({ label, description, control, children }: { label: string; description: string; control?: ReactNode; children?: ReactNode }) {
  return <li className="grid min-w-0 gap-2 py-2">
    <div className="flex min-w-0 items-center gap-3"><span className="grid min-w-0 flex-1"><span className="text-ui font-medium">{label}</span><span className="text-xs text-muted">{description}</span></span>{control}</div>
    {children}
  </li>;
}

/** The project's environment as it is in Settings, with one new part. */
function Settings({ command, setCommand }: { command?: string; setCommand(command?: string): void }) {
  const field = useRef<HTMLDivElement>(null);
  const add = (name: string) => <Button variant="secondary" aria-label={`Add ${name}`}><PlusIcon size={16} />Add</Button>;
  return <div className="overflow-auto"><section className="mx-auto max-w-2xl p-8">
    <h2 className="m-0 mb-4 text-ui font-semibold">Storefront environment</h2>
    <ul className="ui-dividers m-0 list-none p-0" aria-label="Environment">
      <Part label="Dev server" description="Starts this project. Worktrees get a free port in $PORT" control={command === undefined
        ? <Button variant="secondary" aria-label="Add dev server" onClick={() => { setCommand(''); requestAnimationFrame(() => field.current?.querySelector('input')?.focus()); }}><PlusIcon size={16} />Add</Button>
        : <IconButton label="Remove dev server" onClick={() => setCommand(undefined)}><XIcon size={16} /></IconButton>}>
        {command !== undefined && <div ref={field}><Input aria-label="Dev server" value={command} spellCheck={false} autoComplete="off" placeholder="pnpm dev"
          className="ui-input min-h-8 w-full px-3 py-1 font-mono! text-xs!" onValueChange={setCommand} /></div>}
      </Part>
      <Part label="Setup script" description="Runs in each new worktree" control={<IconButton label="Remove setup script"><XIcon size={16} /></IconButton>}>
        <Textarea aria-label="Setup script" rows={1} defaultValue="pnpm install" className="min-h-0! font-mono! text-xs!" />
      </Part>
      <Part label="Files to copy" description="Ignored by Git, such as .env" control={add('files to copy')} />
      <Part label="Actions" description="Commands to run from a thread" control={add('action')} />
    </ul>
  </section></div>;
}

/** The project's command, set or changed without leaving the thread. */
function SetupDialog({ command, onClose, onSave }: { command: string; onClose(): void; onSave(command: string, start: boolean): void }) {
  const [draft, setDraft] = useState(command);
  const given = draft.trim();
  return <Modal open title={command ? 'Edit dev server' : 'Set up dev server'} onOpenChange={(open) => { if (!open) onClose(); }}>
    <form className="mt-3 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (given) onSave(given, true); }}>
      <p className="text-ui text-muted">Every thread in Storefront uses this command.</p>
      <div className="grid gap-1">
        <TextField autoFocus label="Command" value={draft} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder="pnpm dev" className="font-mono! text-xs!"
          onChange={(event) => setDraft(event.currentTarget.value)} />
        <p className="text-xs text-muted">Each worktree gets a free port in <code className="font-mono">$PORT</code>.</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="button" variant="secondary" disabled={!given} onClick={() => onSave(given, false)}>Save</Button>
        <Button type="submit" variant="primary" disabled={!given}>Save and start</Button>
      </div>
    </form>
  </Modal>;
}

function App() {
  const [theme, setTheme] = useState<(typeof themes)[number]['value']>('dark');
  const [view, setView] = useState<(typeof views)[number]['value']>('thread');
  const [place, setPlace] = useState<Place>('local');
  const [editing, setEditing] = useState(false);
  const [saved, setState] = useState<State>('running');
  const [command, setCommand] = useState<string | undefined>(usual);
  const [tabs, setTabs] = useState<Tab[]>(['page', 'output']);
  const [tab, setTab] = useState<Tab | undefined>('page');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const state: State = command?.trim() ? saved : 'unset';
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (value: Tab) => { setTabs((open) => open.includes(value) ? open : [...open, value]); setTab(value); };
  const settle = (next: State) => {
    clearTimeout(timer.current);
    if (next === 'unset') setCommand(undefined);
    else { setCommand((now) => now?.trim() ? now : usual); setState(next); }
  };
  const dev: Dev = {
    state, place, command: command ?? '',
    start: () => { settle('starting'); timer.current = setTimeout(() => setState('running'), 1600); },
    stop: () => settle('stopped'), openPage: () => show('page'), showOutput: () => show('output'), edit: () => setEditing(true),
  };
  const all = {
    page: { value: 'page' as const, label: state === 'running' ? 'Checkout' : 'New page', icon: <GlobeIcon size={16} />, content: <WebPage dev={dev} /> },
    output: { value: 'output' as const, label: 'Dev server', icon: <ServerIcon size={16} />, content: state === 'unset' ? <EmptyState icon={<ServerIcon size={16} />} title="No dev server" action={<Button variant="secondary" onClick={dev.edit}>Set up dev server</Button>} /> : <Output dev={dev} /> },
    changes: { value: 'changes' as const, label: 'Changes', icon: <DiffIcon size={16} />, content: <EmptyState icon={<DiffIcon size={16} />} title="No changes" /> },
  };
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2 *:max-w-full *:overflow-x-auto">
      <h1 className="m-0 me-auto text-ui font-semibold">Dev server</h1>
      <Segments label="Show" value={view} options={views} onChange={setView} />
      <Segments label="State" value={state} options={states} onChange={settle} />
      <Segments label="Thread runs in" value={place} options={places} onChange={setPlace} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {editing && <SetupDialog command={command ?? ''} onClose={() => setEditing(false)}
      onSave={(next, start) => { setEditing(false); setCommand(next); if (start) dev.start(); else settle('stopped'); }} />}
    {view === 'settings' ? <Settings command={command} setCommand={setCommand} /> : <div className="stage">
      <Chat state={state} />
      <div className="pane"><PaneTabs<Tab> label="Open tabs" value={tab} onChange={setTab} onAdd={show}
        onClose={(closed) => { const left = tabs.filter((item) => item !== closed); setTabs(left); if (tab === closed) setTab(left[0]); }}
        tabs={tabs.map((name) => all[name])}
        additions={[{ value: 'page', label: 'Browser', icon: <GlobeIcon size={16} /> }, { value: 'changes', label: 'Changes', icon: <DiffIcon size={16} /> }]}
        actions={<IconButton label="Collapse right sidebar" side="bottom"><PanelRightCloseIcon size={16} /></IconButton>} /></div>
    </div>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
