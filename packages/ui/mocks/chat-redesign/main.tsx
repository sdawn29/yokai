import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownIcon, Button, ClockIcon, EllipsisIcon, IconButton, Keycaps, Notice, PanelLeftCloseIcon, PanelRightOpenIcon, SearchIcon, Segments,
  SettingsIcon, StatusLabel, StopIcon, SummaryIcon, TriangleAlertIcon, XIcon } from '../../src';
import { Claude, Diff, Files, Foot, Live, Mark, Mention, Output, Progress, Work, You } from './parts';
import type { Step } from './parts';
import { diff, Chips, Box, Approval, Question, Code, Table, Page, Diagram, Picture, Plan, Answered, Agent, File } from './widgets';
import './style.css';

const states = [['new', 'New'], ['working', 'Working'], ['approval', 'Approval'], ['question', 'Question'], ['finished', 'Finished'], ['failed', 'Failed']] as const;
type State = typeof states[number][0];
type Go = (state: State) => void;

const looked: Step[] = [
  { thought: 'It only fails on a second run, so something must survive between tests.' },
  { kind: 'search', verb: 'Searched', target: 'shared.db' },
  { kind: 'read', verb: 'Read', target: 'sample.test.ts' }, { kind: 'read', verb: 'Read', target: 'temp-dir.ts' },
];
const fixed: Step[] = [
  { plan: 'Give each test its own folder' },
  { thought: 'Both tests open the same file. A temporary folder for each removes the shared state.' },
  { kind: 'edit', verb: 'Edited', target: 'temp-dir.ts', add: 22, del: 0 },
  { kind: 'edit', verb: 'Edited', target: 'sample.test.ts', add: 14, del: 6, detail: <Diff rows={diff} />, open: true },
  { kind: 'edit', verb: 'Edited', target: 'package.json', add: 1, del: 1 },
  { plan: 'Run the suite twice' },
  { kind: 'run', verb: 'Ran', target: 'pnpm --filter @yokai/desktop test', note: 'Allowed once', detail: <Output command="pnpm --filter @yokai/desktop test">{'running 24 tests\n24 passed'}</Output> },
  { kind: 'run', verb: 'Ran', target: 'pnpm --filter @yokai/desktop test', detail: <Output command="pnpm --filter @yokai/desktop test">{'running 24 tests\n24 passed'}</Output> },
];

/* ---------- The window ---------- */

const Turn = ({ children, by = false, prompt }: { children: ReactNode; by?: boolean; prompt: ReactNode }) => <article className="group/turn relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
  {prompt}
  <div role="group" aria-label="Claude Code" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
    {by && <p className="flex items-center gap-2 text-xs text-subtle"><Claude /><span className="font-semibold text-ink">Claude Code</span>Opus 5.6</p>}
    {children}</div></article>;

function Thread({ state }: { state: State }) {
  return <>
    <Turn by prompt={<You>Why is <Mention name="sample.test.ts" /> flaky?</You>}>
      <Work summary="Searched once, read 2 files" time="14s" steps={looked} />
      <div className="prose"><p>Both tests write to the same <code>shared.db</code>. The first run leaves rows behind, so the second run reads more than it wrote.</p>
        <ul><li>It passes alone, because nothing ran before it.</li><li>It fails in a suite about one time in four.</li></ul></div>
      <Foot meta="11:02" />
    </Turn>
    <Turn prompt={<You>Fix it, and run the suite twice</You>}>
      {state === 'working' && <><div className="prose"><p>Each test now gets its own folder. I’m running the suite to check it.</p></div>
        <Work add={37} del={7} live={<Live label="Running" target="pnpm --filter @yokai/desktop test" />} from={12} steps={fixed.slice(0, 5)} /></>}
      {(state === 'approval' || state === 'question') && <><div className="prose"><p>{state === 'approval' ? 'Each test now gets its own folder. Next I need to run the suite.' : 'There are a few ways to keep these apart.'}</p></div>
        <Work summary={state === 'approval' ? 'Edited 3 files' : 'Read 2 files'} {...(state === 'approval' && { add: 37, del: 7 })} steps={state === 'approval' ? fixed.slice(0, 5) : looked} /></>}
      {state === 'finished' && <><Work summary="Edited 3 files, ran 2 commands" time="1m 12s" steps={fixed} />
        <div className="prose"><p>Fixed. Each test makes its own folder, and the suite passed twice in a row.</p></div><Code /><Files /><Foot latest meta="11:09" /></>}
      {state === 'failed' && <><Work summary="Edited 3 files, ran 1 command" failed={1} time="48s" steps={[...fixed.slice(0, 5), { kind: 'run', verb: 'Run', target: 'pnpm --filter @yokai/desktop test', state: 'failed', open: true, detail: <Output command="pnpm --filter @yokai/desktop test">{'running 24 tests\nError: spawn pnpm ENOENT'}</Output> }]} />
        <Notice title="The turn failed" actions={<Button variant="secondary">Retry</Button>}>Claude Code closed before it finished. The edits it made are kept.</Notice><Foot meta="11:09" /></>}
    </Turn>
  </>;
}

function Dock({ state, go }: { state: State; go: Go }) {
  return <div className="grid min-w-0 gap-2">
    {state === 'approval' ? <Approval go={go} /> : state === 'question' ? <Question go={go} />
      : <Box key={state} running={state === 'working'} top={state === 'working' && <Progress />} placeholder={state === 'working' ? 'Guide the current response' : state === 'new' ? 'Describe a task' : undefined}
        hint={state === 'working' && <><Keycaps keys="⌘↵" />to steer</>} onSend={() => go('working')} onStop={() => go('finished')} />}
    <Chips />
  </div>;
}

function Window({ state, go, narrow }: { state: State; go: Go; narrow: boolean }) {
  const fresh = state === 'new';
  return <div className={`mx-auto flex h-[820px] w-full overflow-hidden rounded-overlay border border-solid border-edge bg-canvas ${narrow ? 'max-w-md' : ''}`}>
    {!narrow && <aside aria-label="Sidebar" className="flex w-58 shrink-0 flex-col border-e border-solid border-line bg-sidebar text-ui max-lg:hidden">
      <div className="flex h-toolbar items-center justify-end px-2"><IconButton label="Hide sidebar"><PanelLeftCloseIcon /></IconButton></div>
      <div className="grid gap-0.5 px-2">
        <span className="flex h-7.5 items-center gap-2 px-2"><SearchIcon />Search</span>
        <span className="px-2 pt-3 pb-1 text-caption font-semibold text-subtle">yokai</span>
        <span className={`flex h-7.5 items-center gap-2 rounded-control px-2 ${fresh ? 'text-muted' : 'bg-selected'}`}><span className="grid w-4 place-items-center">
          {state === 'approval' || state === 'question' ? <TriangleAlertIcon className="text-caution" /> : state === 'working' ? <span className="ui-spinner" /> : null}</span><span className="truncate">Fix the flaky test</span></span>
        <span className="flex h-7.5 items-center gap-2 px-2 ps-8 text-muted">Tidy the release notes</span>
      </div>
      <div className="rule-t mt-auto flex h-toolbar items-center gap-2 px-3 font-semibold"><Mark />yokai<SettingsIcon className="ms-auto text-muted" /></div>
    </aside>}
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="rule-b flex h-toolbar shrink-0 items-center gap-2 ps-4 pe-2 text-ui">
        {fresh ? <h2 className="font-semibold">New thread</h2> : <><span className="text-subtle">yokai</span><span className="text-subtle">/</span><h2 className="min-w-0 truncate font-semibold">Fix the flaky test</h2></>}
        <span className="ms-auto flex items-center gap-1">
          {state === 'working' && <StatusLabel indicator="running" tint>Working</StatusLabel>}{(state === 'approval' || state === 'question') && <StatusLabel indicator="attention" tint>Needs you</StatusLabel>}
          {!fresh && <><IconButton label="Thread actions" side="bottom"><EllipsisIcon /></IconButton><IconButton label="Summary" side="bottom"><SummaryIcon /></IconButton></>}
          <IconButton label="Show right sidebar" side="bottom"><PanelRightOpenIcon /></IconButton></span>
      </header>
      {fresh ? <div className="m-auto grid w-full max-w-208 gap-6 px-4 pb-24 md:px-8">
        <div className="grid justify-items-center gap-3"><Mark size={40} /><h3 className="text-title font-semibold tracking-tight">Start a conversation</h3></div><Dock state={state} go={go} />
      </div> : <>
        <div key={state} tabIndex={0} role="log" aria-label="Agent conversation" className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" ref={(element) => { if (element) element.scrollTop = element.scrollHeight; }}>
          <div className="mx-auto grid w-full max-w-208 grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6 md:px-8"><Thread state={state} /></div></div>
        <div className="mx-auto w-full max-w-208 shrink-0 px-4 pb-3 md:px-8"><Dock state={state} go={go} /></div></>}
    </div>
  </div>;
}

/* ---------- Every part ---------- */

const Part = ({ name, note, children }: { name: string; note?: string; children: ReactNode }) => <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2">
  <h3 className="text-ui font-semibold">{name}</h3>{note && <p className="text-xs text-muted">{note}</p>}<div className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-1">{children}</div></section>;
const Group = ({ name, children }: { name: string; children: ReactNode }) => <section className="grid gap-4"><h2 className="rule-b pb-2 text-title font-semibold">{name}</h2>
  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(28rem,100%),1fr))] gap-x-8 gap-y-8">{children}</div></section>;

function Mock() {
  const [state, setState] = useState<State>('finished');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState<'wide' | 'narrow'>('wide');
  document.documentElement.dataset.theme = theme;
  return <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-12 px-4 py-8 text-ui">
    <header className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="grid gap-1"><h1 className="text-title font-semibold">Chat view redesign</h1>
        <p className="text-muted">Pick a state, or use the window: send a message, stop, allow or answer. Every part is listed below it.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="State" value={state} options={states.map(([value, label]) => ({ value, label }))} onChange={(next) => setState(next)} /></div>
        <span className="flex-1" />
        <Segments label="Width" value={width} options={[{ value: 'wide', label: 'Wide' }, { value: 'narrow', label: 'Narrow' }]} onChange={(next) => setWidth(next)} />
        <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next)} />
      </div>
      <Window state={state} go={setState} narrow={width === 'narrow'} />
    </header>

    <section className="grid gap-4"><h2 className="rule-b pb-2 text-title font-semibold">What changes</h2>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] gap-x-8 gap-y-4">{[
        ['One column', 'Messages, cards and the message box share the same two edges. Today they are about 12 px apart.'],
        ['Turns read as pairs', '16 px from prompt to reply, 32 px between turns. Hidden actions no longer hold an empty row.'],
        ['Log or card', 'Work the agent did is a bare log. Anything you can open, copy or answer is a card. Nothing else gets an edge.'],
        ['One card', 'Code, pages, diagrams, files, plans and questions share one header, one fill and one radius, split by rules, with no box inside a box.'],
        ['One place to act', 'Plan, subagents and the message box become one box. An approval or question takes its place, and your draft comes back after.'],
        ['Said once', 'An approval shows in its card, not also as a tool row and a waiting line. Its outcome stays on the call it allowed.'],
      ].map(([name, text]) => <div key={name}><dt className="font-semibold">{name}</dt><dd className="m-0 mt-1 text-xs text-muted">{text}</dd></div>)}</dl></section>

    <Group name="Messages">
      <Part name="Your message" note="Point at it for Edit and Copy, beside the bubble."><You>Fix it, and run the suite twice</You></Part>
      <Part name="With files and a steer"><div className="flex justify-end"><File /></div><You>Here is the log from <Mention name="sample.test.ts" /></You><You steered>Leave the helper names alone</You></Part>
      <Part name="Agent name" note="Shown on the first reply and when the agent or model changes, not on every turn."><p className="flex items-center gap-2 text-xs text-subtle"><Claude /><span className="font-semibold text-ink">Claude Code</span>Opus 5.6</p></Part>
      <Part name="End of a reply" note="Always there on the latest reply, on hover for earlier ones."><Foot latest meta="11:09" /></Part>
    </Group>

    <Group name="Work log">
      <Part name="Closed" note="Says what was done rather than how many calls it took."><Work summary="Edited 3 files, ran 2 commands" add={37} del={7} time="1m 12s" steps={fixed} /><Work summary="Edited 3 files, ran 1 command" failed={1} time="48s" steps={fixed} /><Work summary="Thought for 24s" steps={[{ thought: 'The two tests share one file.' }]} /></Part>
      <Part name="Running" note="The newest call and one clock. The only place the face appears in a thread."><Work live={<Live label="Thinking" />} from={4} steps={looked} /><Work live={<Live label="Editing" target="temp-dir.ts" />} from={21} steps={looked} /></Part>
      <Part name="Open" note="Plan steps head the calls they led to, and an approval stays on its call."><Work open summary="Edited 3 files, ran 2 commands" time="1m 12s" steps={fixed} /></Part>
      <Part name="Failed call" note="Starts open."><Work open summary="Ran 1 command" failed={1} steps={[{ kind: 'run', verb: 'Run', target: 'pnpm test', state: 'failed', open: true, detail: <Output command="pnpm test">{'Error: spawn pnpm ENOENT'}</Output> }]} /></Part>
    </Group>

    <Group name="Reply widgets">
      <Part name="Code"><Code /><Code shell /></Part>
      <Part name="Page from an agent"><Page /></Part>
      <Part name="Changed files"><Files /></Part>
      <Part name="Proposed plan"><Plan /></Part>
      <Part name="Diagram"><Diagram /></Part>
      <Part name="Table"><Table /></Part>
      <Part name="Picture"><Picture /></Part>
      <Part name="Notices"><Notice title="The turn failed" actions={<Button variant="secondary">Retry</Button>}>Claude Code closed before it finished.</Notice>
        <Notice tone="caution" title="Request denied">It was too large to show.</Notice><p className="flex items-center gap-2 text-xs text-muted"><StopIcon size={12} />You stopped this response</p><Answered /></Part>
    </Group>

    <Group name="Needs you">
      <Part name="Command"><Approval /></Part><Part name="Edit"><Approval kind="edit" /></Part>
      <Part name="Plan"><Approval kind="plan" /></Part><Part name="Several answers"><Question multiple dock={false} /></Part>
    </Group>

    <Group name="Message box">
      <Part name="Ready"><Box /><Chips /></Part>
      <Part name="Written, in Plan mode"><Box text="Plan a move to temporary folders" /><Chips plan /></Part>
      <Part name="Working" note="Plan and subagents sit in the box. Select a line to open it."><Box running top={<Progress />} placeholder="Guide the current response" hint={<><Keycaps keys="⌘↵" />to steer</>} /></Part>
      <Part name="Queued message"><Box running placeholder="Queue a message for after this response" top={<div className="rule-b flex items-center gap-1 py-1 ps-3 pe-1 text-xs"><ClockIcon className="me-1 shrink-0 text-subtle" /><span className="min-w-0 flex-1 truncate"><span className="text-subtle">Queued </span>Then update the notes</span><Button className="text-xs">Edit</Button><IconButton label="Remove queued message"><XIcon /></IconButton></div>} /></Part>
      <Part name="With files"><Box text="Here is the log" tray={<div className="flex flex-wrap gap-2 px-2 pt-2"><File remove /></div>} /></Part>
      <Part name="Dropping a file"><Box over /></Part>
    </Group>

    <Group name="Beside the thread">
      <Part name="Subagents"><Agent name="Explore" state="running" tail="Searching for other tests that share a file" /><Agent name="Review" state="on" tail="No other test opens shared.db." /><Agent name="Docs" state="failed" tail={<Notice form="line">The subagent ran out of context.</Notice>} /></Part>
      <Part name="Over the thread" note="These float, so they alone cast a shadow. Summary keeps its own mock.">
        <div className="flex w-full max-w-80 items-center gap-1 justify-self-end rounded-field border border-solid border-edge bg-panel p-1 shadow-overlay"><SearchIcon className="ms-2 shrink-0 text-subtle" /><input aria-label="Find in thread" defaultValue="folder" className="min-w-0 flex-1 border-0 bg-transparent px-1 text-ui outline-none focus-visible:bg-transparent!" /><span className="shrink-0 text-xs tabular-nums text-subtle">2 of 5</span><IconButton label="Next match"><ArrowDownIcon /></IconButton><IconButton label="Close"><XIcon /></IconButton></div>
        <Button variant="secondary" className="justify-self-center text-xs shadow-overlay"><ArrowDownIcon />Jump to latest</Button></Part>
    </Group>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
