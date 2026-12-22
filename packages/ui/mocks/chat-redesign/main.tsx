import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownIcon, ArrowRightIcon, BranchIcon, Button, ChevronLeftIcon, ClockIcon, CopyButton, CornerDownLeftIcon, EllipsisIcon, ExpandIcon,
  FileTypeIcon, GlobeIcon, HandIcon, IconButton, ImageIcon, Keycaps, ListChecksIcon, Notice, PanelLeftCloseIcon, PanelRightOpenIcon,
  PaperclipIcon, PlusIcon, QuestionIcon, SearchIcon, Segments, SettingsIcon, StatusLabel, StopIcon, SubagentsIcon, SummaryIcon, TerminalIcon, TriangleAlertIcon, XIcon, ZoomInIcon, ZoomOutIcon } from '../../src';
import { Cap, Card, Claude, Counts, Diff, Enter, Files, Foot, Live, Mark, Mention, Output, Progress, Work, You, copy } from './parts';
import type { Step } from './parts';
import './style.css';

const states = [['new', 'New'], ['working', 'Working'], ['approval', 'Approval'], ['question', 'Question'], ['finished', 'Finished'], ['failed', 'Failed']] as const;
type State = typeof states[number][0];
type Go = (state: State) => void;

const diff = [" test('writes a row', async () => {", "-  const file = 'shared.db';", '+  const dir = await makeTempDir();', "+  const file = join(dir, 'test.db');", '   const db = open(file);'];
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

/* ---------- Message box ---------- */

const Chip = ({ children, tone = '', label }: { children: ReactNode; tone?: string; label?: string }) =>
  <button type="button" aria-label={label} className={`ui-chip ui-press hover:bg-raised ${tone}`}>{children}</button>;

function Chips({ plan }: { plan?: boolean }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <Chip><BranchIcon />main</Chip>
    {plan && <Chip tone="text-info" label="Turn off Plan mode"><ListChecksIcon />Plan<XIcon size={12} /></Chip>}
    <span className="flex-1" />
    <Chip><HandIcon />Ask</Chip>
    <Chip tone="text-ink"><Claude />Opus 5.6<span className="text-subtle">High</span></Chip>
  </div>;
}

function Box({ top, placeholder = 'Message Claude Code', text = '', running, hint, over, tray, onSend, onStop }: {
  top?: ReactNode; placeholder?: string; text?: string; running?: boolean; hint?: ReactNode; over?: boolean; tray?: ReactNode; onSend?(): void; onStop?(): void;
}) {
  const [draft, setDraft] = useState(text);
  return <form className="relative min-w-0 overflow-hidden rounded-surface border border-solid border-line bg-sidebar" onSubmit={(event) => { event.preventDefault(); onSend?.(); }}>
    {top}{tray}
    <div className="flex items-end gap-2 p-2">
      <button type="button" aria-label="Add" className="ui-press grid size-main shrink-0 place-items-center rounded-control text-muted hover:bg-raised hover:text-ink"><PlusIcon /></button>
      <textarea aria-label="Message" rows={1} value={draft} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)}
        className="field-sizing-content max-h-40 min-h-8 min-w-0 flex-1 resize-none border-0 bg-transparent py-1.5 text-ui outline-none placeholder:text-subtle focus-visible:bg-transparent!" />
      {hint && <span className="flex h-8 shrink-0 items-center gap-2 text-caption text-muted">{hint}</span>}
      {running ? <Button variant="danger" aria-label="Stop response" className="size-main! shrink-0 p-0!" onClick={onStop}><StopIcon /></Button>
        : <Button type="submit" aria-label="Send message" variant={draft ? 'primary' : 'action'} disabled={!draft} className="size-main! shrink-0 p-0!"><CornerDownLeftIcon /></Button>}
    </div>
    {over && <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] bg-selected text-ui font-medium"><PaperclipIcon />Drop to attach</div>}
  </form>;
}

const Stop = () => <IconButton label="Stop response" shortcut="⌘." danger><StopIcon /></IconButton>;
const Attention = () => <TriangleAlertIcon className="shrink-0 text-caution" />;

function Approval({ kind = 'command', go = () => undefined, dock = true }: { kind?: 'command' | 'edit' | 'plan'; go?: Go; dock?: boolean }) {
  const title = { command: 'Run this command?', edit: 'Edit this file?', plan: 'Start on this plan?' }[kind];
  return <Card dock={dock} label="Approval required" icon={<Attention />} title={<span className="text-ui">{title}</span>} meta="yokai/apps/desktop" actions={<Stop />} footer={<>
    {kind !== 'plan' && <Button className="me-auto text-xs font-normal text-muted">Full request</Button>}
    <Button onClick={() => go('finished')}>{kind === 'plan' ? 'Keep planning' : 'Deny'}<Cap>Esc</Cap></Button>
    {kind === 'edit' && <Button variant="secondary">Allow all edits</Button>}
    <Button variant="primary" onClick={() => go('finished')}>{kind === 'plan' ? 'Approve plan' : 'Allow once'}<Enter /></Button>
  </>}>
    {kind === 'command' && <>
      <pre className="rule-t m-0 px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere"><span className="text-subtle">$ </span>pnpm --filter @yokai/desktop test && rm -rf .cache/fixtures</pre>
      <p className="flex items-start gap-2 px-3 pb-2 text-caution"><TriangleAlertIcon size={12} className="mt-[3px] shrink-0" />Deletes files</p>
    </>}
    {kind === 'edit' && <div className="rule-t"><div className="flex h-7.5 items-center gap-2 px-3"><FileTypeIcon path="sample.test.ts" /><code className="font-mono">sample.test.ts</code><span className="ms-auto"><Counts add={2} del={1} /></span></div><Diff rows={diff} /></div>}
    {kind === 'plan' && <div className="prose rule-t px-3 py-2"><ol><li>Add <code>makeTempDir</code> to the test helpers.</li><li>Use it in both tests.</li><li>Run the suite twice.</li></ol></div>}
  </Card>;
}

function Question({ go = () => undefined, dock = true, multiple = false }: { go?: Go; dock?: boolean; multiple?: boolean }) {
  const [picks, setPicks] = useState<number[]>(multiple ? [0, 1] : [0]);
  const options = multiple ? [['Unit tests', ''], ['Desktop tests', 'about 4 minutes'], ['Storybook', '']] : [['A folder for each test', 'slower by about 1 s'], ['One folder for each file', 'tests in a file still share'], ['Keep the shared file', 'run tests one at a time']];
  return <Card dock={dock} label="Question" icon={<QuestionIcon className="shrink-0 text-caution" />} title={<span className="text-ui">{multiple ? 'Which suites should run?' : 'How should the tests be kept apart?'}</span>}
    meta={multiple ? '2 of 2' : undefined} actions={<Stop />} footer={<>
      {multiple && <Button className="me-auto"><ChevronLeftIcon size={12} />Back</Button>}
      <Button onClick={() => go('finished')}>Skip<Cap>Esc</Cap></Button><Button variant="primary" disabled={!picks.length} onClick={() => go('finished')}>{multiple ? 'Send answers' : 'Send answer'}<Enter /></Button></>}>
    <div role={multiple ? 'group' : 'radiogroup'} aria-label="Answers" className="rule-t p-1">{options.map(([name, note], index) => {
      const on = picks.includes(index);
      return <label key={name} className={`flex min-h-7.5 cursor-pointer items-center gap-2 rounded-control px-2 ${on ? 'bg-selected' : 'hover:bg-raised'}`}>
        <input type={multiple ? 'checkbox' : 'radio'} name={`q-${dock}`} checked={on} className="m-0 size-4 shrink-0 accent-(--color-primary)"
          onChange={() => setPicks(multiple ? on ? picks.filter((pick) => pick !== index) : [...picks, index] : [index])} />
        <span className="text-ui">{name}</span><span className="min-w-0 truncate text-subtle">{note}</span><span className="ms-auto"><Cap>{String(index + 1)}</Cap></span></label>;
    })}
      <label className="flex min-h-7.5 items-center gap-2 rounded-control px-2 focus-within:bg-raised"><PlusIcon className="shrink-0 text-subtle" />
        <input aria-label="Other" placeholder="Something else" className="min-w-0 flex-1 border-0 bg-transparent text-ui outline-none placeholder:text-subtle focus-visible:bg-transparent!" /></label>
    </div>
  </Card>;
}

/* ---------- Reply widgets ---------- */

const WrapIcon = () => <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M4 18h5M15 16l-2 2 2 2" /></svg>;

function Code({ shell }: { shell?: boolean }) {
  const [wrap, setWrap] = useState(false);
  return <Card label="Code" icon={<FileTypeIcon path={shell ? 'a.sh' : 'a.ts'} />} title={shell ? 'Shell' : 'TypeScript'} actions={<>
    {shell && <IconButton label="Run in a new terminal"><TerminalIcon /></IconButton>}
    <IconButton label="Wrap lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapIcon /></IconButton><CopyButton label="Copy code" onCopy={copy} /></>}>
    <pre tabIndex={0} className={`rule-t m-0 overflow-x-auto px-3 py-2 font-mono text-xs leading-5 ${wrap ? 'whitespace-pre-wrap' : ''}`}>{shell ? 'pnpm --filter @yokai/desktop test' : <>
      <span className="k">export async function</span> <span className="f">makeTempDir</span>() {'{\n'}{'  '}<span className="k">return</span> <span className="f">mkdtemp</span>(join(tmpdir(), <span className="s">'yokai-'</span>));{'\n}'}</>}</pre>
  </Card>;
}

function Table() {
  return <div className="overflow-x-auto rounded-field border border-solid border-line bg-sidebar"><table className="w-full border-collapse text-start text-xs">
    <thead><tr className="text-subtle">{['Test', 'Before', 'After'].map((name, index) => <th key={name} className={`h-9 px-3 font-semibold ${index ? 'text-end' : 'text-start'}`}>{name}</th>)}</tr></thead>
    <tbody>{[['writes a row', '3 of 10 failed', '10 of 10 passed'], ['reads it back', '2 of 10 failed', '10 of 10 passed']].map((row) => <tr key={row[0]} className="rule-t">
      {row.map((cell, index) => <td key={index} className={`h-7.5 px-3 tabular-nums ${index ? 'text-end' : ''}`}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

function Page() {
  const [view, setView] = useState<'page' | 'code'>('page');
  const [count, setCount] = useState(24);
  return <Card label="Page" icon={<GlobeIcon className="shrink-0 text-subtle" />} title="Suite time estimate" actions={<>
    <Segments label="Page view" value={view} options={[{ value: 'page', label: 'Preview' }, { value: 'code', label: 'Code' }]} onChange={(next) => setView(next)} />
    <CopyButton label="Copy source" onCopy={copy} /><IconButton label="Expand page"><ExpandIcon /></IconButton></>}>
    {view === 'page' ? <div className="rule-t grid gap-3 p-4 text-ui">
      <label className="flex items-center gap-3"><span className="shrink-0 text-muted">Tests</span><input type="range" min={1} max={100} value={count} onChange={(event) => setCount(Number(event.target.value))} className="min-w-0 flex-1 accent-(--color-primary)" /><span className="w-8 text-end tabular-nums">{count}</span></label>
      <p className="text-title font-semibold tabular-nums">{(count * 0.4).toFixed(1)} s</p><p className="text-xs text-muted">With a folder for each test, at 0.4 s a test</p>
    </div> : <pre className="rule-t m-0 px-3 py-2 font-mono text-xs leading-5 text-muted">{'<label>Tests\n  <input type="range" min="1" max="100">\n</label>'}</pre>}
  </Card>;
}

function Diagram() {
  const box = (x: number, name: string) => <g key={name}><rect x={x} y="20" width="112" height="36" rx="10" fill="var(--color-raised)" /><text x={x + 56} y="43" textAnchor="middle" fill="var(--color-ink)" fontSize="13">{name}</text></g>;
  return <Card label="Diagram" icon={<FileTypeIcon path="flow.mmd" />} title="Diagram" actions={<><IconButton label="Zoom out"><ZoomOutIcon /></IconButton><IconButton label="Zoom in"><ZoomInIcon /></IconButton>
    <CopyButton label="Copy source" onCopy={copy} /><IconButton label="Expand diagram"><ExpandIcon /></IconButton></>}>
    <svg role="img" aria-label="Test, temporary folder, database" viewBox="0 0 456 76" className="rule-t mx-auto block w-full max-w-lg p-2">
      {box(4, 'Test')}{box(172, 'Own folder')}{box(340, 'Database')}
      {[118, 286].map((x) => <path key={x} d={`M${x} 38h48m-6-5 6 5-6 5`} fill="none" stroke="var(--color-subtle)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />)}</svg>
  </Card>;
}

const Picture = () => <Card label="Picture" icon={<ImageIcon className="shrink-0 text-subtle" />} title="empty-state.png" actions={<IconButton label="Expand picture"><ExpandIcon /></IconButton>}>
  <div className="rule-t grid h-32 place-items-center bg-inset"><Mark size={40} /></div></Card>;

const Plan = () => <Card label="Proposed plan" icon={<ListChecksIcon className="shrink-0 text-subtle" />} title="Proposed plan" actions={<CopyButton label="Copy plan" onCopy={copy} />}
  footer={<><Button variant="secondary">Request changes</Button><Button variant="primary">Implement plan</Button></>}>
  <div className="prose rule-t px-3 py-2"><ol><li>Add <code>makeTempDir</code> to the test helpers.</li><li>Use it in both tests.</li><li>Run the suite twice.</li></ol></div></Card>;

const Answered = () => <div className="-mx-2 flex min-h-7.5 items-center gap-2 px-2 text-xs"><QuestionIcon className="shrink-0 text-subtle" /><span className="shrink-0 text-muted">You answered</span><span className="min-w-0 truncate">A folder for each test</span></div>;

function Agent({ name, state, tail }: { name: string; state: 'running' | 'on' | 'failed'; tail: ReactNode }) {
  return <Card label={name} icon={<SubagentsIcon className={`shrink-0 ${state === 'failed' ? 'text-danger' : 'text-subtle'}`} />} title={name}
    actions={<><StatusLabel indicator={state}>{{ running: 'Running', on: 'Completed', failed: 'Failed' }[state]}</StatusLabel>
      {state === 'running' && <IconButton label={`Stop ${name}`} danger><StopIcon /></IconButton>}<IconButton label={`Open ${name} transcript`}><ArrowRightIcon /></IconButton></>}>
    <div className="rule-t px-3 py-2 leading-5 text-muted">{tail}</div></Card>;
}

const File = ({ remove }: { remove?: boolean }) => <span className="flex h-8 max-w-full items-center gap-2 rounded-control bg-raised ps-2 pe-1 text-xs">
  <FileTypeIcon path="run.log" /><span className="truncate">run.log</span><span className="shrink-0 pe-1 text-subtle">12 KB</span>{remove && <IconButton label="Remove run.log"><XIcon size={12} /></IconButton>}</span>;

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
