import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownIcon, ArrowUpIcon, Button, CheckIcon, ComposeIcon, CopyButton, DiffIcon, FileTypeIcon, ForkIcon, IconButton, RetryIcon, Segments, Spinner, StatusLabel, StopIcon, TriangleAlertIcon, XIcon } from '../../src';
import { Card, Clock, Counts, Files, Foot, icons, Mark, You, copy } from '../chat-redesign/parts';
import type { Step } from '../chat-redesign/parts';
import { states, turnsFor } from './data';
import type { State, Turn } from './data';
import { Answer, Bottom, busy, By, column, Dock, Ending, Scroll, timeOf, Window, WorkLine } from './shared';
import type { Go, Width } from './shared';
import './style.css';

type Call = Extract<Step, { kind: string }>;

type View = { turns: Turn[]; state: State; go: Go };

/* ---------- Today ---------- */

function Today({ turns, state, go }: View) {
  return <><Scroll><div className={`${column} grid grid-cols-[minmax(0,1fr)] gap-8 py-6`}>{turns.map((turn) => <article key={turn.id} className="group/turn relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
    <You>{turn.prompt}</You>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">{turn.id === 1 && <By />}
      {busy(turn) ? <><Answer turn={turn} /><WorkLine turn={turn} /></> : <><WorkLine turn={turn} /><Answer turn={turn} /></>}
      <Ending turn={turn} go={go} />{turn.files && <Files />}{!busy(turn) && <Foot latest={turn.id === 4} meta={turn.at} />}</div>
  </article>)}</div></Scroll><Bottom><Dock state={state} go={go} /></Bottom></>;
}

/* ---------- A. Page: your words are the headings ---------- */

function Page({ turns, state, go }: View) {
  return <><Scroll><div className={`${column} grid grid-cols-[minmax(0,1fr)] gap-8 pb-6`}>{turns.map((turn) => <article key={turn.id} className="group/turn min-w-0">
    <header className="rule-b sticky top-0 z-10 flex min-h-toolbar items-start gap-2 bg-canvas py-2">
      <h3 className="line-clamp-2 min-w-0 flex-1 py-0.5 text-sm font-semibold wrap-anywhere">{turn.prompt}</h3>
      <span className="flex shrink-0 opacity-0 group-focus-within/turn:opacity-100 group-hover/turn:opacity-100"><IconButton label="Edit and resend" side="bottom"><ComposeIcon /></IconButton><CopyButton label="Copy message" onCopy={copy} /></span>
      <time className="shrink-0 py-1 text-xs tabular-nums text-subtle">{turn.at}</time>
    </header>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-4"><Answer turn={turn} /><Ending turn={turn} go={go} />{turn.files && <Files />}
      <div className="relative"><WorkLine turn={turn.files ? { ...turn, add: undefined } : turn} />
        {!busy(turn) && <span className={`absolute end-14 top-0 flex ${turn.id === 4 ? '' : 'opacity-0 group-focus-within/turn:opacity-100 group-hover/turn:opacity-100'}`}>
          <CopyButton label="Copy reply" onCopy={copy} /><IconButton label="Fork conversation"><ForkIcon /></IconButton>{turn.id === 4 && <IconButton label="Retry"><RetryIcon /></IconButton>}</span>}</div>
    </div>
  </article>)}</div></Scroll><Bottom><Dock state={state} go={go} /></Bottom></>;
}

/* ---------- B. Margin: work beside the words ---------- */

const isCall = (step: Step): step is Call => 'kind' in step;
const tracks = 'mx-auto w-full max-w-260 px-4 @4xl/work:grid @4xl/work:grid-cols-[minmax(0,1fr)_17rem] @4xl/work:gap-8 @4xl/work:px-8';

function Notes({ turn, shown, onShow }: { turn: Turn; shown?: Call; onShow(call?: Call): void }) {
  const calls = turn.steps.filter(isCall);
  return <aside aria-label="Work for this turn" className="sticky top-6 hidden w-full min-w-0 grid-cols-[minmax(0,1fr)] content-start self-start text-xs text-muted @4xl/work:grid">
    <div className="flex min-h-7.5 items-start gap-2 px-2 py-1.5">
      {turn.live ? <><Mark working /><span className="shimmer">{turn.live.label}</span><Clock from={turn.live.from} /></>
        : <><span className="min-w-0 flex-1 text-ink">{turn.summary}</span><span className="shrink-0 tabular-nums text-subtle">{timeOf(turn)}</span></>}
    </div>
    <ul className="m-0 list-none p-0">{calls.map((call, index) => {
      const Icon = icons[call.kind];
      const line = <><Icon className={`shrink-0 ${call.state === 'failed' ? 'text-danger' : 'text-subtle'}`} /><span className="sr-only">{call.verb}</span><code className="min-w-0 truncate font-mono">{call.target}</code>
        <span className="ms-auto flex shrink-0 items-center">{call.add !== undefined && <Counts add={call.add} del={call.del ?? 0} />}{call.state === 'failed' && <StatusLabel indicator="failed">Failed</StatusLabel>}{call.state === 'running' && <Spinner />}</span></>;
      const row = 'flex h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start';
      return <li key={index}>{call.detail ? <button type="button" aria-expanded={shown === call} onClick={() => onShow(shown === call ? undefined : call)} className={`${row} hover:bg-raised hover:text-ink ${shown === call ? 'bg-selected text-ink' : ''}`}>{line}</button>
        : <div className={row}>{line}</div>}</li>;
    })}</ul>
    {turn.files && <Button variant="ghost" className="justify-self-start px-2 text-xs"><DiffIcon />View changes</Button>}
  </aside>;
}

function MarginTurn({ turn, go }: { turn: Turn; go: Go }) {
  const [shown, setShown] = useState<Call | undefined>(turn.steps.filter(isCall).find((call) => call.open));
  return <article className={`${tracks} group/turn relative`}>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4"><You>{turn.prompt}</You>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">{turn.id === 1 && <By />}
        <div className="@4xl/work:hidden"><WorkLine turn={turn} /></div>
        {shown && <div className="rise hidden @4xl/work:block"><Card label="Step details" icon={<FileTypeIcon path={shown.kind === 'run' ? 'a.sh' : shown.target} />} title={shown.kind === 'run' ? 'Command' : shown.target}
          actions={<IconButton label="Close details" onClick={() => setShown(undefined)}><XIcon /></IconButton>}><div className="rule-t">{shown.detail}</div></Card></div>}
        <Answer turn={turn} /><Ending turn={turn} go={go} />{turn.files && <div className="@4xl/work:hidden"><Files /></div>}
        {turn.id === 4 && !busy(turn) && <Foot latest meta={turn.at} />}</div></div>
    <Notes turn={turn} shown={shown} onShow={setShown} />
  </article>;
}

function Margin({ turns, state, go }: View) {
  return <><Scroll><div className="grid grid-cols-[minmax(0,1fr)] gap-8 py-6">{turns.map((turn) => <MarginTurn key={turn.id} turn={turn} go={go} />)}</div></Scroll>
    <Bottom className={tracks}><Dock state={state} go={go} /></Bottom></>;
}

/* ---------- C. Turns: one at a time ---------- */

const Shape = ({ state }: { state: State }) => <span className="flex h-lh w-4 shrink-0 items-center justify-center">
  {state === 'working' ? <Spinner /> : state === 'approval' ? <TriangleAlertIcon className="text-caution" /> : state === 'failed' ? <XIcon size={12} className="text-danger" />
    : state === 'stopped' ? <StopIcon size={12} className="text-subtle" /> : <CheckIcon size={12} className="text-positive" />}</span>;
const words: Record<State, string> = { working: 'Working', approval: 'Needs you', finished: 'Finished', stopped: 'Stopped', failed: 'Failed' };

function Turns({ turns, state, go }: View) {
  const [at, setAt] = useState(turns.length - 1);
  const turn = turns[at]!;
  const last = at === turns.length - 1;
  const send: Go = (next) => { setAt(turns.length - 1); go(next); };
  return <div className="flex min-h-0 flex-1">
    <nav aria-label="Turns" className="hidden w-60 shrink-0 overflow-y-auto border-e border-solid border-line p-2 @3xl/work:block">
      <ol className="m-0 grid list-none gap-1 p-0">{turns.map((item, index) => <li key={item.id}>
        <button type="button" aria-current={index === at || undefined} onClick={() => setAt(index)} className={`flex w-full min-w-0 gap-2 rounded-control px-2 py-2 text-start text-ui ${index === at ? 'bg-selected' : 'text-muted hover:bg-raised'}`}>
          <Shape state={item.state} /><span className="grid min-w-0 flex-1 gap-1"><span className="line-clamp-2 wrap-anywhere">{item.prompt}</span>
            <span className="flex gap-2 text-xs text-subtle"><span className="sr-only">{item.state === 'finished' && 'Finished'}</span>{item.state === 'finished' ? item.time : words[item.state]}{item.add !== undefined && <Counts add={item.add} del={item.del ?? 0} />}<span className="ms-auto tabular-nums">{item.at}</span></span></span>
        </button></li>)}</ol></nav>
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="rule-b flex h-9 shrink-0 items-center gap-1 ps-4 pe-2 text-xs text-muted @3xl/work:hidden"><span className="tabular-nums">Turn {at + 1} of {turns.length}</span><span className="flex-1" />
        <IconButton label="Previous turn" side="bottom" disabled={!at} onClick={() => setAt(at - 1)}><ArrowUpIcon /></IconButton><IconButton label="Next turn" side="bottom" disabled={last} onClick={() => setAt(at + 1)}><ArrowDownIcon /></IconButton></div>
      <Scroll key={`${at}-${state}`} start><article className={`${column} group/turn relative grid grid-cols-[minmax(0,1fr)] gap-4 py-6`}>
        <You>{turn.prompt}</You>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"><By />
          {busy(turn) ? <><Answer turn={turn} /><WorkLine turn={turn} /></> : <><WorkLine turn={turn} /><Answer turn={turn} /></>}
          <Ending turn={turn} go={send} />{turn.files && <Files />}{!busy(turn) && <Foot latest meta={turn.at} />}</div></article></Scroll>
      <Bottom>{!last && <div className="flex justify-center pb-2"><Button variant="secondary" className="text-xs" onClick={() => setAt(turns.length - 1)}><ArrowDownIcon />Go to latest turn</Button></div>}
        <Dock state={state} go={send} /></Bottom></div>
  </div>;
}

const views = {
  today: { name: 'Today', view: Today, line: 'The current chat view, for comparison.', notes: [] },
  page: { name: 'A. Page', view: Page, line: 'Your prompts become headings and the thread reads as a document.', notes: [
    ['What changes', 'No bubbles. A prompt is a heading that stays at the top while you read its reply. The answer comes first, and one line at the end holds the work, the time and the actions.'],
    ['Better at', 'Long replies and long threads: you always see which question you are reading the answer to. It works the same at every width.'],
    ['Costs', 'It feels less like a chat. Text an agent writes between tool calls would have to move into the work log, and long prompts are cut to two lines.'] ] },
  margin: { name: 'B. Margin', view: Margin, line: 'The words stay in the middle and the work sits beside them.', notes: [
    ['What changes', 'Each turn’s files, commands and changes are listed in a margin beside its reply. Select a row to open its diff or output in the reply column.'],
    ['Better at', 'Following what an agent touches as it works, without opening the log. Replies are left with only what was said.'],
    ['Costs', 'It needs about 900 px. With the right sidebar open or in a narrow window it goes back to today’s closed line, so the layout changes with the width.'] ] },
  turns: { name: 'C. Turns', view: Turns, line: 'A list of turns, with one open at a time.', notes: [
    ['What changes', 'A list beside the thread shows every prompt with its state, time and line counts. Only the chosen turn is on screen. Narrow windows step through turns with two buttons.'],
    ['Better at', 'Going back to an earlier answer, and seeing which turn changed code or failed. Long threads stay light.'],
    ['Costs', 'You can no longer scroll through the whole conversation. It adds a second list beside the sidebar, and Find in thread would have to switch turns.'] ] },
} satisfies Record<string, { name: string; view(props: View): ReactNode; line: string; notes: string[][] }>;
type Name = keyof typeof views;

function Mock() {
  const [name, setName] = useState<Name>('page');
  const [state, setState] = useState<State>('finished');
  const [width, setWidth] = useState<Width>('wide');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const { view: View, line, notes } = views[name];
  return <main className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><h1 className="text-title font-semibold">Chat view directions</h1>
      <Segments label="Direction" value={name} options={(Object.keys(views) as Name[]).map((value) => ({ value, label: views[value].name }))} onChange={(next) => setName(next)} /><p className="text-muted">{line}</p></div>
    <div className="flex flex-wrap items-center gap-2">
      <Segments label="State" value={state} options={states.map(([value, label]) => ({ value, label }))} onChange={(next) => setState(next)} /><span className="flex-1" />
      <Segments label="Width" value={width} options={[{ value: 'wide', label: 'Wide' }, { value: 'pane', label: 'Right sidebar' }, { value: 'narrow', label: 'Narrow' }]} onChange={(next) => setWidth(next)} />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next)} /></div>
    <Window state={state} width={width} onPane={() => setWidth(width === 'pane' ? 'wide' : 'pane')}><View key={`${name}-${name === 'turns' ? '' : state}`} turns={turnsFor(state)} state={state} go={setState} /></Window>
    {notes.length > 0 && <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] gap-x-8 gap-y-4">{notes.map(([title, text]) => <div key={title}><dt className="font-semibold">{title}</dt><dd className="m-0 mt-1 text-xs text-muted">{text}</dd></div>)}</dl>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
