import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, BranchIcon, Button, CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CopyButton, DiffIcon, EllipsisIcon,
  FileTypeIcon, FilesPanelIcon, FolderIcon, FolderOpenIcon, IconButton, PanelRightCloseIcon, PlusIcon, SearchField, Segments, SlidersIcon,
  Spinner, StopIcon, SubagentsIcon, TerminalIcon, XIcon,
} from '../../src';
import { Face, Float, Group, Row, useUi, Tap } from './kit';
import type { View } from './kit';

type Line = [kind: ' ' | '+' | '-', number: number, text: string];
const patches: { name: string; folder: string; add: number; cut: number; lines: Line[] }[] = [
  { name: 'session.ts', folder: 'src/auth', add: 9, cut: 4, lines: [
    [' ', 12, 'export async function signIn(user: User) {'], [' ', 13, '  const session = create(user);'], ['-', 14, '  redirect(session.next);'], ['-', 15, '  await save(session);'],
    ['+', 14, '  await save(session);'], ['+', 15, '  redirect(session.next ?? "/");'], [' ', 16, '}'] ] },
  { name: 'session.test.ts', folder: 'test/auth', add: 26, cut: 0, lines: [
    ['+', 1, 'test("saves before redirecting", async () => {'], ['+', 2, '  await signIn(ada);'], ['+', 3, '  expect(saved).toBe(true);'], ['+', 4, '});'] ] },
  { name: 'README.md', folder: '', add: 2, cut: 1, lines: [['-', 8, 'Sign in, then open the app.'], ['+', 8, 'Sign in to return to where you were.']] },
];
const tint = { ' ': '', '+': 'bg-positive-soft', '-': 'bg-danger-soft' };

const Box = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => <Tap role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center border-0 bg-transparent">
  <span className={`grid size-5 place-items-center rounded-md ${on ? 'bg-primary text-on-primary' : 'border border-solid border-subtle'}`}>{on && <CheckIcon size={14} />}</span></Tap>;

function Changes() {
  const { open } = useUi();
  const [scope, setScope] = useState<'turn' | 'open' | 'commits'>('open');
  const [shown, show] = useState<string | undefined>('session.ts');
  const [picked, pick] = useState(['session.ts', 'session.test.ts']);
  const toggle = (name: string) => pick(picked.includes(name) ? picked.filter((value) => value !== name) : [...picked, name]);
  return <>
    <div className="fade-top absolute inset-0 overflow-y-auto overscroll-contain pb-48 pt-28">
      <div className="px-4 pb-3"><Segments<'turn' | 'open' | 'commits'> label="Which changes" value={scope} onChange={setScope} options={[{ value: 'turn', label: 'Last turn' }, { value: 'open', label: 'Uncommitted 3' }, { value: 'commits', label: 'Commits 2' }]} /></div>
      {scope === 'commits' ? <div className="grid gap-4 px-4 pt-2">
        <Group label="Not pushed yet"><Row label="Rename the settings page" detail="Today at 9:40" end="8f2c1ab" /><Row label="Add export to CSV" detail="Yesterday at 17:05" end="31d90e7" /></Group>
        <Button variant="secondary" className="h-12 rounded-field"><ArrowUpIcon size={18} />Push 2 commits</Button>
      </div> : patches.filter(({ name }) => scope === 'open' || name !== 'README.md').map(({ name, folder, add, cut, lines }) => <section key={name} className="rule-b">
        <header className={`flex min-h-14 items-center ${scope === 'open' ? 'ps-1' : 'ps-4'}`}>
          {scope === 'open' && <Box on={picked.includes(name)} label={`Include ${name}`} onClick={() => toggle(name)} />}
          <Tap aria-expanded={shown === name} onClick={() => show(shown === name ? undefined : name)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 text-start text-ink">
            <FileTypeIcon path={name} size={20} /><span className="grid min-w-0 flex-1"><span className="truncate text-ui">{name}</span>{folder && <span className="truncate text-caption text-subtle">{folder}</span>}</span>
            <span className="text-xs text-positive">+{add}</span>{cut > 0 && <span className="text-xs text-danger">−{cut}</span>}
          </Tap>
          <IconButton label={`Actions for ${name}`} onClick={() => open('fileMenu')}><EllipsisIcon size={18} /></IconButton>
        </header>
        {shown === name && <div className="sideways appear bg-inset pb-2 font-mono"><pre className="w-max min-w-full">{lines.map(([kind, number, text], index) => <span key={index} className={`flex min-h-6 items-center pe-4 ${tint[kind]}`}>
          <span className="w-10 shrink-0 pe-2 text-end text-caption text-subtle">{number}</span><span className={`w-4 shrink-0 ${kind === '+' ? 'text-positive' : 'text-danger'}`}>{kind === '-' ? '−' : kind}</span>{text}</span>)}</pre></div>}
      </section>)}
    </div>
    {scope === 'open' && <div className="glass absolute inset-x-3 bottom-[calc(var(--bottom)+4.75rem)] flex items-center gap-1 rounded-overlay p-1.5">
      <Box on={picked.length === 3} label="Include every file" onClick={() => pick(picked.length === 3 ? [] : patches.map(({ name }) => name))} />
      <span className="flex-1 text-xs text-muted">{picked.length} of 3 files</span>
      <Button variant="primary" disabled={!picked.length} onClick={() => open('commit')} className="h-11 rounded-field px-5">Commit</Button>
    </div>}
  </>;
}

const source = ['import { create, save } from "./store";', 'import type { User } from "../user";', '', '/** Signs a person in and sends them on. */', 'export async function signIn(user: User) {', '  const session = create(user);', '  await save(session);', '  redirect(session.next ?? "/");', '}', '', 'export async function signOut() {', '  await clear();', '  redirect("/login");', '}'];
/** Enough coloring for a mock: comments, strings and keywords. */
const colored = (text: string) => text.split(/(\/\*\*.*\*\/|"[^"]*"|\b(?:import|from|type|export|async|function|const|await)\b)/).map((part, index) =>
  <span key={index} className={part.startsWith('/**') ? 'text-subtle' : part.startsWith('"') ? 'text-positive' : index % 2 ? 'text-violet' : ''}>{part}</span>);

function Files() {
  const [file, read] = useState<string>();
  const [tabs, setTabs] = useState(['session.ts', 'login.ts']);
  const [query, search] = useState('');
  const [closed, fold] = useState<string[]>(['test']);
  const enter = (name: string) => { if (!tabs.includes(name)) setTabs([...tabs, name]); read(name); };
  const tree: [depth: number, name: string, folder?: boolean, inside?: string][] = [[0, 'src', true], [1, 'auth', true, 'src'], [2, 'session.ts', false, 'auth'], [2, 'store.ts', false, 'auth'], [1, 'login.ts', false, 'src'], [1, 'app.css', false, 'src'], [0, 'test', true], [1, 'session.test.ts', false, 'test'], [0, 'package.json'], [0, 'README.md']];
  const hidden = (inside?: string): boolean => Boolean(inside && (closed.includes(inside) || hidden(tree.find(([, name]) => name === inside)?.[3])));
  const rows = query ? tree.filter(([, name, folder]) => !folder && name.toLowerCase().includes(query.toLowerCase())) : tree.filter(([, , , inside]) => !hidden(inside));
  return <div className="fade-top absolute inset-0 overflow-y-auto overscroll-contain pb-32 pt-28">
    {file ? <div className="push">
      <div className="flex items-center pe-2 ps-1"><IconButton label="Back to files" onClick={() => read(undefined)}><ChevronLeftIcon size={22} /></IconButton>
        <div className="min-w-0 flex-1"><h2 className="truncate text-ui font-semibold">{file}</h2><p className="text-caption text-subtle">src/auth</p></div><CopyButton label="Copy path" onCopy={() => Promise.resolve()} /></div>
      <div className="sideways flex gap-2 px-4 py-2">{tabs.map((name) => <span key={name} className={`flex h-9 shrink-0 items-center rounded-control ps-3 text-xs ${name === file ? 'bg-selected' : 'bg-ink/5 text-muted'}`}>
        <Tap onClick={() => read(name)} className="flex h-9 items-center gap-2 border-0 bg-transparent p-0 text-inherit"><FileTypeIcon path={name} size={16} />{name}</Tap>
        <Tap aria-label={`Close ${name}`} onClick={() => { const left = tabs.filter((tab) => tab !== name); setTabs(left); if (name === file) read(left[0]); }} className="grid h-9 w-9 place-items-center border-0 bg-transparent p-0 text-subtle"><XIcon size={14} /></Tap></span>)}</div>
      <div className="sideways pt-2"><pre className="w-max min-w-full font-mono">{source.map((text, index) => <span key={index} className="flex min-h-6 items-center pe-4"><span className="w-12 shrink-0 pe-4 text-end text-subtle">{index + 1}</span><span>{colored(text)}</span></span>)}</pre></div>
    </div> : <>
      <div className="px-4 pb-2"><SearchField page label="Search files" value={query} onValueChange={search} /></div>
      <ul>{rows.map(([depth, name, folder]) => <li key={name}><Tap aria-expanded={folder ? !closed.includes(name) : undefined} onClick={() => folder ? fold(closed.includes(name) ? closed.filter((value) => value !== name) : [...closed, name]) : enter(name)}
        className="flex min-h-12 w-full items-center gap-3 rounded-none border-0 bg-transparent pe-4 text-start text-ui text-ink active:bg-ink/5" style={{ paddingInlineStart: 20 + (query ? 0 : depth * 24) }}>
        {folder ? closed.includes(name) ? <FolderIcon size={20} className="text-muted" /> : <FolderOpenIcon size={20} className="text-muted" /> : <FileTypeIcon path={name} size={20} />}
        <span className="min-w-0 flex-1 truncate">{name}</span>{folder && <ChevronRightIcon size={14} className={`text-subtle transition-transform ${closed.includes(name) ? '' : 'rotate-90'}`} />}</Tap></li>)}</ul>
      {!rows.length && <p className="px-5 py-3 text-xs text-muted">No file has that name.</p>}
    </>}
  </div>;
}

const answers: Record<string, string[]> = { ls: ['README.md  package.json  src  test'], 'git status': ['On branch main', '3 files changed'], 'npm test': ['12 passing (1.4s)'] };
function Terminal() {
  const [tab, pick] = useState(1);
  const [count, add] = useState(2);
  const [log, setLog] = useState<string[][]>([['npm test -- auth', '✓ saves before redirecting', '✓ returns to a deep link', '12 passing (1.4s)']]);
  const [text, type] = useState('');
  const [ctrl, hold] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  return <>
    <div className="fade-top absolute inset-0 overflow-y-auto overscroll-contain pb-48 pt-28" onClick={() => field.current?.focus()}>
      <div className="sideways flex gap-2 px-4 pb-4">{Array.from({ length: count }, (_, index) => index + 1).map((number) => <Tap key={number} aria-pressed={tab === number} onClick={() => pick(number)}
        className={`h-9 shrink-0 rounded-control border-0 px-3 text-xs ${tab === number ? 'bg-selected text-ink' : 'bg-ink/5 text-muted'}`}>Terminal {number}</Tap>)}
        {count < 4 && <Tap aria-label="New terminal" onClick={() => { add(count + 1); pick(count + 1); }} className="grid h-9 w-11 place-items-center rounded-control border-0 bg-ink/5 text-muted"><PlusIcon size={16} /></Tap>}</div>
      <pre className="whitespace-pre-wrap px-4 font-mono">
        {tab === 1 ? log.map(([command, ...output], index) => <span key={index}><span className="text-info">web-app</span> <span className="text-subtle">$</span> {command}{'\n'}<span className="text-muted">{output.map((line) => `${line}\n`)}</span></span>) : tab === 2 ? <span className="text-muted">{'> vite\n\nready on http://localhost:3000\n\n'}</span> : null}
      </pre>
      <form className="flex px-4 font-mono text-xs" onSubmit={(event) => { event.preventDefault(); if (text.trim()) setLog([...log, [text, ...(answers[text.trim()] ?? [`zsh: command not found: ${text.trim().split(' ')[0]}`])]]); type(''); }}>
        <span className="text-info">web-app</span><span className="px-2 text-subtle">$</span><input ref={field} aria-label="Command" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} onChange={(event) => type(event.target.value)} className="min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-xs text-ink outline-none" /></form>
    </div>
    <div role="group" aria-label="Terminal keys" className="absolute inset-x-3 bottom-[calc(var(--bottom)+4.75rem)] grid grid-cols-7 gap-1">
      {([['Escape', 'Esc'], ['Tab', 'Tab'], ['Control', 'Ctrl'], ['Left arrow', <ArrowLeftIcon key="l" size={18} />], ['Down arrow', <ArrowDownIcon key="d" size={18} />], ['Up arrow', <ArrowUpIcon key="u" size={18} />], ['Right arrow', <ArrowRightIcon key="r" size={18} />]] as const).map(([name, face]) =>
        <Tap key={name} aria-label={name} aria-pressed={name === 'Control' ? ctrl : undefined} onClick={() => { if (name === 'Control') hold(!ctrl); if (name === 'Up arrow') type(log.at(-1)?.[0] ?? ''); }}
          className="glass ui-press grid h-11 place-items-center rounded-control p-0 text-xs text-ink aria-pressed:bg-ink aria-pressed:text-canvas">{face}</Tap>)}
    </div>
  </>;
}

function Agent({ name, state, task, steps, stop }: { name: string; state: 'running' | 'done'; task: string; steps: ReactNode; stop?: boolean }) {
  const { open } = useUi();
  const [stopped, end] = useState(false);
  const running = state === 'running' && !stopped;
  return <section className="group-fill grid gap-3 rounded-surface p-4">
    <header className="flex items-center gap-3"><Face mood={running ? 'working' : stopped ? 'asleep' : 'done'} size={32} /><div className="min-w-0 flex-1"><h3 className="truncate text-ui font-semibold">{name}</h3>
      <p className={`text-xs ${running ? 'text-info' : stopped ? 'text-muted' : 'text-positive'}`}>{running ? 'Running' : stopped ? 'Stopped' : 'Done'}</p></div>
      {stop && running && <IconButton danger label={`Stop ${name}`} onClick={() => end(true)}><StopIcon size={18} /></IconButton>}</header>
    <p className="text-xs text-muted">{task}</p>{steps}
    <Button variant="secondary" className="rounded-field" onClick={() => open('subagent')}>Open transcript</Button>
  </section>;
}

const Subagents = () => <div className="fade-top absolute inset-0 grid content-start gap-3 overflow-y-auto overscroll-contain px-4 pb-32 pt-28">
  <Agent name="Explorer" state="running" stop task="Find every place that saves a session" steps={<p className="flex items-center gap-2 text-xs"><Spinner />Searching src for save(</p>} />
  <Agent name="Reviewer" state="done" task="Check the redirect fix for open redirects" steps={<p className="text-xs">No open redirect. The next page is checked against this site’s own routes.</p>} />
</div>;

function Extension() {
  const [hi, greet] = useState(false);
  return <div className="absolute inset-0 grid content-center justify-items-center gap-4 px-8 pb-32 pt-28 text-center">
    <p className="text-title font-semibold">{hi ? 'Hello from Mac mini' : 'Hello Yokai'}</p><p className="text-ui text-muted">A view added by an extension. It works here the way it does on your Mac.</p><Button variant="secondary" className="rounded-field px-5" onClick={() => greet(!hi)}>{hi ? 'Start over' : 'Say hello'}</Button></div>;
}

const places = [['changes', 'Changes', DiffIcon], ['files', 'Files', FilesPanelIcon], ['terminal', 'Terminal', TerminalIcon], ['subagents', 'Subagents', SubagentsIcon]] as const;
const shownViews: Record<View, () => ReactNode> = { changes: Changes, files: Files, terminal: Terminal, subagents: Subagents, extension: Extension };

export function Workspace() {
  const { go, view, show, open } = useUi();
  const Shown = shownViews[view];
  return <>
    <Shown />
    <header className="absolute inset-x-3 top-(--top) z-10 flex items-center justify-between gap-2">
      <Float><IconButton label="Back to chat" onClick={() => go('chat')}><PanelRightCloseIcon size={22} /></IconButton></Float>
      <Float className="min-w-0"><Tap onClick={() => open('branch')} className="flex h-11 min-w-0 items-center gap-2 border-0 bg-transparent px-4 text-xs font-semibold text-ink"><BranchIcon size={18} /><span className="truncate">main</span><span className="flex items-center font-normal text-subtle"><ArrowUpIcon size={12} />2</span><ChevronDownIcon size={12} /></Tap></Float>
      <Float><IconButton label="View options" onClick={() => open('options')}><SlidersIcon size={22} /></IconButton></Float>
    </header>
    <nav aria-label="Workspace views" className="glass absolute inset-x-3 bottom-(--bottom) grid grid-cols-5 rounded-overlay p-1.5">
      {places.map(([id, name, Icon]) => <Tap key={id} aria-current={view === id ? 'page' : undefined} onClick={() => show(id)}
        className={`ui-press relative grid h-13 content-center justify-items-center gap-1 rounded-field border-0 p-0 text-caption leading-4 ${view === id ? 'bg-ink/10 text-ink' : 'bg-transparent text-muted'}`}><Icon size={22} />{name}</Tap>)}
      <Tap aria-current={view === 'extension' ? 'page' : undefined} onClick={() => open('more')} className={`ui-press grid h-13 content-center justify-items-center gap-1 rounded-field border-0 p-0 text-caption leading-4 ${view === 'extension' ? 'bg-ink/10 text-ink' : 'bg-transparent text-muted'}`}><PlusIcon size={22} />More</Tap>
    </nav>
  </>;
}
