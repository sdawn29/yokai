import { use, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, CopyButton, FileTypeIcon, ForkIcon, IconButton, Notice, RetryIcon, Segments, StopIcon } from '../../src';
import { Claude, Diff, Files, Live, Mention, Output, Seamless, Work, You, copy } from '../chat-redesign/parts';
import type { Step } from '../chat-redesign/parts';
import { Answered, Approval, Chips, Diagram, Page, Picture, Plan, Question, diff } from '../chat-redesign/widgets';
import { Bottom, column, Dock, Scroll, Window } from '../chat-directions/shared';
import type { Width } from '../chat-directions/shared';
import { Markdown, sample } from './markdown';
import { WorkLine } from './work';
import './style.css';

const test = 'pnpm --filter @yokai/desktop test';
const look: Step[] = [{ kind: 'search', verb: 'Searched', target: 'shared.db' }, { kind: 'read', verb: 'Read', target: 'sample.test.ts' }, { kind: 'read', verb: 'Read', target: 'history.test.ts' }];
const edit: Step[] = [{ kind: 'edit', verb: 'Edited', target: 'temp-dir.ts', add: 22, del: 0 }, { kind: 'edit', verb: 'Edited', target: 'sample.test.ts', add: 14, del: 6 }, { kind: 'edit', verb: 'Edited', target: 'package.json', add: 1, del: 1 }];
const run: Step = { kind: 'run', verb: 'Ran', target: test, detail: <Output command={test}>{'running 24 tests\n24 passed'}</Output> };
const failedRun: Step = { ...run, verb: 'Run', state: 'failed', open: true, detail: <Output command={test}>{'running 24 tests\nError: spawn pnpm ENOENT'}</Output> };

const read = (target: string): Step => ({ kind: 'read', verb: 'Read', target });
const Field = ({ label, children }: { label: string; children: string }) => <div className="px-4 py-2"><p className="text-subtle">{label}</p><pre className="overflow-x-auto font-mono leading-5.5">{children}</pre></div>;
const diffed: Step[] = edit.map((step, index) => index === 1 ? { ...step, detail: <Diff rows={diff} /> } as Step : step);
const long: Step[] = [
  { thought: 'It only fails on a second run, so something must survive between tests. I’ll look for every place that opens the file.' },
  { kind: 'search', verb: 'Searched', target: 'shared.db' }, { kind: 'list', verb: 'Listed', target: 'apps/desktop/test' },
  ...['sample.test.ts', 'history.test.ts', 'export.test.ts', 'import.test.ts', 'settings.test.ts', 'temp-dir.ts'].map(read),
  { thought: 'Two of them share it. A temporary folder for each test removes the shared state.' }, ...diffed,
  { ...run, note: 'Allowed once' } as Step, run,
  { kind: 'tool', verb: 'Used', target: 'tickets_comment', detail: <div className="py-1 text-xs"><Field label="Input">{'{ "ticket": "DESK-214", "text": "Fixed" }'}</Field><Field label="Output">Comment added</Field></div> },
];

type Turn = {
  prompt?: ReactNode; steer?: string; files?: string[]; by?: string;
  /** Text and widgets in the order the agent sent them. */
  reply: ReactNode;
  /** The same reply with its work where it happened: text, or the summary and steps of the calls made there. */
  flow?: (string | { summary?: string; steps: Step[]; live?: string; open?: boolean })[];
  changed?: boolean; work: { summary?: string; steps: Step[]; failed?: number; live?: string; open?: boolean };
  at: string;
};

const firstText = 'Two tests write to the same file. The first run leaves rows behind, so the second reads more than it wrote.';
const first: Turn = { prompt: <>Why is <Mention name="sample.test.ts" /> flaky?</>, by: 'Opus 5.6', at: '5 min ago', work: { summary: 'Searched once, read 2 files', steps: look },
  flow: [{ summary: 'Searched once, read 2 files', steps: look }, firstText], reply: <Markdown text={firstText} /> };
const fix = 'Fix it, and run the suite twice';
const talk = ['I’ll find every test that opens the shared file first.', 'Two tests use it. I’m giving each its own folder.', 'Now I’ll run the suite twice to check.', 'Fixed. Each test makes its own folder, and the suite passed twice in a row.'];
const done = { at: '5 min ago', changed: true, work: { summary: 'Searched once, read 2 files, edited 3 files, ran 2 commands', steps: [...look, ...edit, run, run] } };
const quick = { at: '5 min ago', work: { summary: 'Read 2 files', steps: look.slice(1) } };

const flow: NonNullable<Turn['flow']> = [talk[0]!, { summary: 'Searched once, read 2 files', steps: look }, talk[1]!, { summary: 'Edited 3 files', steps: edit },
  talk[2]!, { summary: 'Ran 2 commands', steps: [run, run] }, talk[3]!];

const needs = { command: 'Command', edit: 'Edit', plan: 'Plan', question: 'Question', several: 'Several answers' };
type Need = keyof typeof needs;

const cases: Record<string, { name: string; note: string; turns: Turn[]; top?: boolean }> = {
  thread: { name: 'Thread', note: 'Your messages are bubbles. Tool calls sit between the text where they happened, a line for each run of calls. Switch Work to compare.',
    turns: [first, { ...done, prompt: fix, flow, reply: <Markdown text={talk.join('\n\n')} /> }] },
  running: { name: 'Running', note: 'The newest line is live. New text or calls go under it, and nothing above moves.',
    turns: [first, { prompt: fix, at: '', flow: [...flow.slice(0, 5), { live: test, steps: [{ kind: 'run', verb: 'Running', target: test, state: 'running' }] }], reply: <Markdown text={talk.slice(0, 3).join('\n\n')} />, work: { live: test, steps: [...look, ...edit, { kind: 'run', verb: 'Running', target: test, state: 'running' }] } }] },
  needs: { name: 'Needs you', note: 'An approval or a question takes the place of the message box, as today.',
    turns: [first, { prompt: fix, at: '', flow: flow.slice(0, 4), reply: <Markdown text={talk.slice(0, 2).join('\n\n')} />, work: { summary: 'Searched once, read 2 files, edited 3 files', steps: [...look, ...edit] } }] },
  messages: { name: 'Messages', note: 'A long message, one with files, one you added during a turn, and a change of model.', top: true, turns: [
    { ...quick, by: 'Opus 5.6', prompt: 'Review how our tests make and clean up their files, and tell me what to change. Start with the desktop suite, because that is where the failures are, and then look at the others. The failures began after we moved to one database file. CI runs four workers, my laptop runs eight. Please do not change any code yet.',
      reply: <Markdown text="Each test should own the files it touches. Six tests build a path by hand, and four delete their files at the end of the test body, so a failed check leaves them behind." /> },
    { ...quick, prompt: 'Here is a log from CI', files: ['run.log', 'trace.json'], reply: <Markdown text="Two workers opened `shared.db` within 4 ms of each other." /> },
    { ...done, prompt: fix, steer: 'Leave the helper names alone', reply: <Markdown text={talk[3]!} /> },
    { ...quick, by: 'Sonnet 5.6', prompt: 'Check that fix with a second model', reply: <Markdown text="The fix holds. Nothing outside the two tests opened the old file." /> }] },
  markdown: { name: 'Markdown', note: 'Point at code for its language and actions. Scroll for headings, lists, code, tables, callouts, formulas and footnotes.', top: true,
    turns: [{ ...quick, by: 'Opus 5.6', prompt: 'Explain the problem and the options in full', reply: <Markdown text={sample} /> }] },
  tools: { name: 'Tool calls', note: 'Open a group to see its calls, and a call to see its diff or output. The last turn is still running.', turns: [
    { prompt: 'Fix the flaky test and tell the ticket', by: 'Opus 5.6', at: '5 min ago', reply: <Markdown text="Fixed. Each test makes its own folder, the suite passed twice, and I left a comment on the ticket." />,
      work: { open: true, summary: 'Searched once, read 6 files, edited 3 files, ran 2 commands, used 2 tools', steps: long } },
    { prompt: 'Which pnpm version do we use?', at: '5 min ago', reply: <Markdown text="The repository pins `pnpm` in `package.json`." />, work: { steps: [read('package.json')] } },
    { prompt: 'Is it safe to run them in parallel?', at: '5 min ago', reply: <Markdown text="Yes. No two tests share a file any more." />, work: { summary: 'Thought for 18s', steps: [{ thought: 'Each test has its own folder now, so the number of workers no longer matters.' }] } },
    { prompt: 'Run them all again', at: '5 min ago', reply: <Markdown text="The first run could not find `pnpm`. The second passed after I set the path." />,
      work: { open: true, failed: 1, summary: 'Edited 1 file, ran 2 commands', steps: [failedRun, { kind: 'edit', verb: 'Edit', target: '.env.test', state: 'unconfirmed' }, run] } },
    { prompt: 'Now move the other suites', at: '', reply: <Markdown text="I’m moving the export and import suites first." />,
      work: { open: true, live: test, steps: [...['export.test.ts', 'import.test.ts', 'settings.test.ts'].map(read), { kind: 'edit', verb: 'Edited', target: 'export.test.ts', add: 9, del: 4 },
        { kind: 'run', verb: 'Running', target: test, state: 'running', open: true, detail: <Output command={test}>{'running 24 tests\n11 passed'}</Output> }, { kind: 'edit', verb: 'Edit', target: 'import.test.ts', state: 'queued' }] } }] },
  widgets: { name: 'Widgets', note: 'Widgets sit on the page like text. Point at one for its actions. Scroll for pages, pictures, plans, answers, and stopped and failed turns.', top: true, turns: [
    { ...quick, by: 'Opus 5.6', prompt: 'Draw how it fits together, and let me try the numbers', reply: <><Markdown text="Each test talks to a database in its own folder." /><Diagram /><Markdown text="Move the slider to see how long the suite takes." /><Page /></> },
    { ...quick, prompt: 'Make a picture for the empty state', reply: <><Markdown text="Here is a first version." /><Picture /></> },
    { ...quick, prompt: 'Plan the rest of the move', reply: <><Answered /><Plan /></> },
    { ...done, prompt: 'Go ahead', reply: <Markdown text={talk[3]!} /> },
    { ...quick, prompt: 'Delete the old fixtures', reply: <><Notice tone="caution" title="Request denied">It was too large to show.</Notice><Markdown text="I left the fixtures in place." /></> },
    { at: '5 min ago', changed: true, prompt: 'Move the other suites', reply: <><Markdown text="I’m starting with the settings suite." /><p className="flex items-center gap-2 text-xs text-muted"><StopIcon size={12} />Response stopped.</p></>, work: { summary: 'Edited 3 files', steps: edit } },
    { at: '5 min ago', prompt: 'Run everything again', reply: <Notice title="The turn failed" actions={<Button variant="secondary">Retry</Button>}>Claude Code closed before it finished. The edits it made are kept.</Notice>, work: { summary: 'Ran 1 command', failed: 1, steps: [failedRun] } }] },
};

function PageTurn({ turn, latest, inOrder }: { turn: Turn; latest: boolean; inOrder: boolean }) {
  const { work } = turn;
  const Line = use(Seamless) ? WorkLine : Work;
  const flow = inOrder ? turn.flow : undefined;
  const line = ({ summary, live, ...rest }: Turn['work']) => <Line summary={summary ?? 'Read 1 file'} {...rest} {...(live && { live: <Live label="Running" target={live} />, from: 41 })} />;
  return <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      {turn.files && <div className="flex flex-wrap justify-end gap-2">{turn.files.map((name) => <span key={name} className="flex h-7 items-center gap-2 rounded-control bg-raised px-2 text-xs"><FileTypeIcon path={name} />{name}</span>)}</div>}
      <You>{turn.prompt}</You>{turn.steer && <You steered>{turn.steer}</You>}</div>
    <div role="group" aria-label="Claude Code" className="group/reply grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      {turn.by && <p className="flex items-center gap-2 text-xs text-subtle"><Claude /><span className="font-semibold text-ink">Claude Code</span><span data-meta>{turn.by}</span></p>}
      {flow ? flow.map((part, index) => <div key={index} className="min-w-0">{typeof part === 'string' ? <Markdown text={part} /> : line(part)}</div>) : turn.reply}{turn.changed && <Files />}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
        {!flow && line(work)}
        {turn.at && <div data-meta className="-ms-1.5 flex min-h-control items-center gap-1 text-xs tabular-nums text-subtle opacity-0 group-focus-within/reply:opacity-100 group-hover/reply:opacity-100">
          <CopyButton label="Copy reply" onCopy={copy} /><IconButton label="Fork conversation"><ForkIcon /></IconButton>{latest && <IconButton label="Retry"><RetryIcon /></IconButton>}
          <time className="px-1">{turn.at}</time></div>}
      </div>
    </div>
  </article>;
}

function Mock() {
  const [name, setName] = useState('thread');
  const [need, setNeed] = useState<Need>('command');
  const [width, setWidth] = useState<Width>('wide');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const [look, setLook] = useState<'new' | 'today'>('new');
  const [order, setOrder] = useState<'flow' | 'end'>('flow');
  const { note, turns, top = false } = cases[name]!;
  const state = name === 'running' || name === 'tools' ? 'working' : name === 'needs' ? 'approval' : 'finished';
  return <main className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><h1 className="text-title font-semibold">Page</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Case" value={name} options={Object.entries(cases).map(([value, item]) => ({ value, label: item.name }))} onChange={(next) => setName(next)} /></div>
      <span className="flex-1" />
      {turns.some((turn) => turn.flow) && <Segments label="Work" value={order} options={[{ value: 'flow', label: 'In order' }, { value: 'end', label: 'At the end' }]} onChange={(next) => setOrder(next)} />}
      <Segments label="Look" value={look} options={[{ value: 'new', label: 'New' }, { value: 'today', label: 'Today' }]} onChange={(next) => setLook(next)} />
      <Segments label="Width" value={width} options={[{ value: 'wide', label: 'Wide' }, { value: 'pane', label: 'Right sidebar' }, { value: 'narrow', label: 'Narrow' }]} onChange={(next) => setWidth(next)} />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next)} /></div>
    <div className="flex min-h-control flex-wrap items-center gap-4"><p className="text-muted">{note}</p>
      {name === 'needs' && <Segments label="Request" value={need} options={(Object.keys(needs) as Need[]).map((value) => ({ value, label: needs[value] }))} onChange={(next) => setNeed(next)} />}</div>
    <Seamless value={look === 'new'}><div data-look={look} className="min-w-0"><Window state={state} width={width} onPane={() => setWidth(width === 'pane' ? 'wide' : 'pane')}>
      <Scroll key={`${name}-${look}`} start={top}><div className={`${column} grid grid-cols-[minmax(0,1fr)] gap-8 py-6`}>{turns.map((turn, index) => <PageTurn key={`${name}-${look}-${index}`} turn={turn} latest={index === turns.length - 1} inOrder={order === 'flow'} />)}</div></Scroll>
      <Bottom>{name === 'needs' ? <div className="grid min-w-0 gap-2">
        {need === 'question' || need === 'several' ? <Question key={need} multiple={need === 'several'} go={() => setName('thread')} /> : <Approval kind={need} go={() => setName('thread')} />}<Chips /></div>
        : <Dock state={state} go={(next) => setName(next === 'working' ? 'running' : 'thread')} />}</Bottom></Window></div></Seamless>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
