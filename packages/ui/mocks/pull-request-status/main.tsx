// The pull requests a thread opened: one icon and their count in the left sidebar (S2), and links in a reply (L2).
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { HoverCardContent as SdkHoverCardContent } from '@ui-sdk/react/hover-card';
import {
  ActionMenu, ArrowRightIcon, ArrowUpIcon, Button, CornerDownLeftIcon, EllipsisIcon, FolderIcon, FolderOpenIcon, HoverCard, HoverCardContent, HoverCardTrigger,
  IconButton, MergeIcon, MessageIcon, PlainButton, PlusIcon, PullRequestIcon, QuestionIcon, Segments, Select, Spinner, StatusLabel, XIcon,
} from '../../src';
import { Pane } from '../merge-request/pane';
import type { State as PaneState } from '../merge-request/pane';
import './style.css';

type State = 'failed' | 'ready' | 'checking' | 'review' | 'merged';
type Agent = 'needs' | 'unread' | 'running';
interface Request { number: number; title: string; source: string; state: State }
interface Thread { id: string; title: string; agent?: Agent; requests: Request[] }

const agents: Record<Agent, { word: string; color: string; mark: ReactNode }> = {
  needs: { word: 'Needs you', color: 'text-caution', mark: <QuestionIcon size={16} /> },
  unread: { word: 'New reply', color: 'text-positive', mark: <MessageIcon size={16} /> },
  running: { word: 'Working', color: 'text-info', mark: <Spinner /> },
};
/** In order of urgency: a thread's one icon takes the color of the first that any of its requests is in. */
const states: Record<State, { label: string; long: string; color: string; indicator: 'on' | 'off' | 'running' | 'failed'; pane: PaneState }> = {
  failed: { label: 'Check failed', long: 'test (macos) failed', color: 'text-danger', indicator: 'failed', pane: 'failing' },
  ready: { label: 'Ready to merge', long: 'Ready to merge', color: 'text-positive', indicator: 'on', pane: 'ready' },
  checking: { label: 'Checks running', long: 'Checks running, 2 of 5 done', color: 'text-info', indicator: 'running', pane: 'running' },
  review: { label: 'In review', long: 'Waiting for review by jonas', color: 'text-muted', indicator: 'off', pane: 'waiting' },
  merged: { label: 'Merged', long: 'Merged into main', color: 'text-subtle', indicator: 'on', pane: 'merged' },
};
const order = Object.keys(states) as State[];
const urgent = (requests: Request[]) => order.find((state) => requests.some((request) => request.state === state));
const count = (total: number) => `${total} pull ${total === 1 ? 'request' : 'requests'}`;

const own: Request = { number: 17, title: 'Report token counts for local models', source: 'token-usage', state: 'checking' };
const start: Thread[] = [
  { id: 'approve', title: 'Show approvals as readable requests', agent: 'needs', requests: [] },
  { id: 'retry', title: 'Stop the retry loop on sign-in', agent: 'running', requests: [{ number: 21, title: 'Stop the retry loop on sign-in', source: 'sign-in-retry', state: 'failed' }] },
  { id: 'tokens', title: 'Report token counts for local models', requests: [own,
    { number: 14, title: 'Speed up file search', source: 'faster-search', state: 'review' },
    { number: 12, title: 'Rename the menu bar item, its tooltip and every place in the guide that still calls it the tray', source: 'rename-menu-bar-item', state: 'merged' }] },
  { id: 'theme', title: 'Follow the system theme', requests: [{ number: 19, title: 'Follow the system theme', source: 'system-theme', state: 'ready' }] },
  { id: 'packages', title: 'Update every dependency', requests: ['Electron', 'React', 'Tailwind', 'Vite', 'TypeScript', 'Playwright', 'ESLint', 'Vitest', 'Zod', 'pnpm', 'Storybook', 'Shiki'].map((name, at) => (
    { number: 40 + at, title: `Update ${name}`, source: `update-${name.toLowerCase()}`, state: at < 2 ? 'review' : 'merged' })) },
  { id: 'tray', title: 'Shorten the first run', requests: [{ number: 9, title: 'Shorten the first run', source: 'first-run', state: 'merged' }] },
  { id: 'notes', title: 'Explain how worktrees are named', requests: [] },
];

function RequestIcon({ state, className = '' }: { state: State; className?: string }) {
  const Icon = state === 'merged' ? MergeIcon : PullRequestIcon;
  return <Icon size={16} className={className} />;
}

/** Pointing at the icon, not the row, lists the requests. Pressing it opens the most urgent one. */
function Requests({ thread: { title, requests }, state, onRequest }: { thread: Thread; state: State; onRequest(number: number): void }) {
  const sorted = [...requests].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
  return <HoverCard delay={150} closeDelay={160}>
    <HoverCardTrigger render={<PlainButton aria-label={`${count(requests.length)} of ${title}, ${states[state].label.toLowerCase()}`} onClick={() => onRequest(sorted[0]!.number)}
      className="row-requests"><RequestIcon state={state} className={states[state].color} /><span aria-hidden="true" className="min-w-4 text-end">{requests.length}</span></PlainButton>} />
    <HoverCardContent>
      <ul role="list" aria-label={count(requests.length)} className="p-1 text-xs">{sorted.map((request) => <li key={request.number}>
        <PlainButton className="flex w-full items-start gap-2 rounded-control px-2 py-1 text-start hover:bg-raised" onClick={() => onRequest(request.number)}>
          <RequestIcon state={request.state} className={`mt-px shrink-0 ${states[request.state].color}`} />
          <span className="grid min-w-0 flex-1"><span className="truncate" title={request.title}>{request.title}</span>
            <span className="text-subtle"><span className="tabular-nums">#{request.number}</span> <span className={states[request.state].color}>{states[request.state].label}</span></span></span>
        </PlainButton></li>)}</ul>
    </HoverCardContent>
  </HoverCard>;
}

function Row({ thread, current, onOpen, onRequest }: { thread: Thread; current: boolean; onOpen(): void; onRequest(number: number): void }) {
  const { title, agent, requests } = thread;
  const state = urgent(requests);
  return <li className="thread-row pr-row" data-requests={state && ''}>
    <PlainButton data-row="" aria-current={current ? 'page' : undefined} aria-description={agent && agents[agent].word} onClick={onOpen} className="section-link section-item w-full">
      <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center ${agent ? agents[agent].color : ''}`}>{agent && agents[agent].mark}</span>
      <span className={`min-w-0 flex-1 truncate text-left ${agent ? 'text-ink' : ''}`}>{title}</span>
    </PlainButton>
    <span className="thread-row-actions">
      <ActionMenu label={`Actions for ${title}`} hint="Thread actions" trigger={<EllipsisIcon size={16} />} items={[{ value: 'reply', label: 'Follow up', icon: <CornerDownLeftIcon size={16} /> }]} onAction={onOpen} />
    </span>
    {state && <Requests thread={thread} state={state} onRequest={onRequest} />}
  </li>;
}

/** A bare address becomes the title and number. Words the agent chose are kept. */
function PrLink({ of, onOpen, children }: { of: Request; onOpen(number: number): void; children?: string }) {
  const { long, indicator } = states[of.state];
  const words = children ?? of.title;
  const [first, ...rest] = words.split(' ');
  return <HoverCard delay={450} closeDelay={160}>
    <HoverCardTrigger render={<a href="#" className="pr-link" aria-label={`${words}, pull request ${of.number}: ${long}`} onClick={(event) => { event.preventDefault(); onOpen(of.number); }}>
      {/* The icon never ends a line on its own. */}
      <span className="whitespace-nowrap"><RequestIcon state={of.state} className="me-1" />{first}</span>{rest.length > 0 && ` ${rest.join(' ')}`}
      {!children && <span className="text-subtle"> #{of.number}</span>}
    </a>} />
    <SdkHoverCardContent side="top" align="start" sideOffset={4} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-[60] grid w-72 max-w-[calc(100vw-1.5rem)] gap-2 rounded-field p-3 text-xs shadow-overlay">
      <p className="m-0 font-semibold wrap-anywhere">{of.title}</p>
      <StatusLabel indicator={indicator}>{long}</StatusLabel>
      <span className="flex min-w-0 flex-wrap items-center gap-1 text-subtle"><code className="wrap-anywhere">{of.source}</code><ArrowRightIcon size={12} /><code>main</code></span>
    </SdkHoverCardContent>
  </HoverCard>;
}

function Reply({ thread: { id, requests }, onOpen }: { thread: Thread; onOpen(number: number): void }) {
  if (!requests.length) return <p className="m-0">Done. There is no pull request yet.</p>;
  if (id !== 'tokens') return <><p className="m-0">I opened {requests.length === 1 ? 'a pull request' : `${requests.length} pull requests`}:</p>
    <ul className="m-0 grid list-disc gap-1 ps-5">{requests.map((request) => <li key={request.number}><PrLink of={request} onOpen={onOpen} /></li>)}</ul></>;
  return <>
    <p className="m-0">Ollama and LM Studio send usage in the last chunk, which was thrown away. It is now read, so the context line is right for both.</p>
    <p className="m-0">I pushed <code>token-usage</code> and opened <PrLink of={requests[0]!} onOpen={onOpen} /> into <code>main</code>. It builds on <PrLink of={requests[1]!} onOpen={onOpen}>the file search change</PrLink>, so merge that one first.</p>
    <p className="m-0">Earlier in this thread: <PrLink of={requests[2]!} onOpen={onOpen} />. The usage field itself came from <a className="pr-link" href="#" onClick={(event) => event.preventDefault()}>ollama/ollama#212</a>.</p>
  </>;
}

function Mock() {
  const [threads, setThreads] = useState(start);
  const [current, setCurrent] = useState('tokens');
  const [pane, setPane] = useState<number>();
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [draft, setDraft] = useState('');
  const [sent, setSent] = useState<{ id: string; text: string }[]>([]);
  const timer = useRef<number>(undefined);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const thread = threads.find(({ id }) => id === current)!;
  const change = (id: string, next: Partial<Thread>) => setThreads((all) => all.map((item) => item.id === id ? { ...item, ...next } : item));
  const setState = (number: number, state: State) => setThreads((all) => all.map((item) => ({ ...item, requests: item.requests.map((request) => request.number === number ? { ...request, state } : request) })));
  const shown = threads.flatMap(({ requests }) => requests).find(({ number }) => number === pane);
  const tokens = threads.find(({ id }) => id === 'tokens')!;
  const seventeen = tokens.requests[0]?.state ?? 'none';
  const send = () => {
    if (!draft.trim()) return;
    setSent([...sent, { id: current, text: draft }]); setDraft(''); change(current, { agent: 'running' });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => change(current, { agent: undefined }), 2500);
  };

  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Pull requests of a thread</h1>
      <Select variant="filled" label="State of #17" value={seventeen} items={[...order.map((value) => ({ value, label: `#17: ${states[value].label}` })), { value: 'none', label: 'No pull requests' }]}
        onValueChange={(next) => { if (next === 'none') { change('tokens', { requests: [] }); setPane(undefined); } else change('tokens', { requests: [{ ...own, state: next as State }, ...(tokens.requests.length ? tokens.requests : start[2]!.requests).slice(1)] }); }} />
      <Segments<'idle' | 'running'> label="Agent" value={tokens.agent === 'running' ? 'running' : 'idle'} options={[{ value: 'idle', label: 'Agent done' }, { value: 'running', label: 'Agent working' }]}
        onChange={(next) => change('tokens', { agent: next === 'running' ? 'running' : undefined })} />
      <Segments<'dark' | 'light'> label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={setTheme} />
    </header>
    <div className={`grid min-h-0 grid-cols-[minmax(0,1fr)] ${shown ? 'md:grid-cols-[15rem_minmax(0,1fr)_minmax(0,24rem)]' : 'md:grid-cols-[15rem_minmax(0,1fr)]'}`}>
      <nav aria-label="Threads" className="min-h-0 overflow-y-auto border-0 border-e border-solid border-line bg-sidebar p-2 max-md:hidden">
        <h2 className="section-heading ui-group-label">Projects</h2>
        <PlainButton data-row="" className="section-link w-full text-left font-semibold"><FolderOpenIcon size={16} className="shrink-0" /><span className="min-w-0 flex-1 truncate">yokai</span></PlainButton>
        <ul role="list" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{threads.map((item) => <Row key={item.id} thread={item} current={item.id === current} onOpen={() => setCurrent(item.id)}
          onRequest={(number) => { setCurrent(item.id); setPane(number); }} />)}</ul>
        <PlainButton data-row="" className="section-link mt-2 w-full text-left"><FolderIcon size={16} className="shrink-0" /><span className="min-w-0 flex-1 truncate">ui-sdk</span></PlainButton>
      </nav>
      <section aria-label="Thread" className="flex min-h-0 min-w-0 flex-col">
        <div className="rule-b flex min-h-11 items-center gap-2 px-4 text-ui">
          <span className="text-subtle">yokai</span><span className="text-subtle">/</span><span className="min-w-0 truncate font-semibold">{thread.title}</span>
          {thread.agent === 'running' && <span className="ms-auto shrink-0"><StatusLabel indicator="running" tint>Working</StatusLabel></span>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6"><div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 text-chat">
          <p className="m-0 max-w-[80%] justify-self-end rounded-surface bg-raised px-4 py-2">{thread.title}, then open a pull request.</p>
          <Reply thread={thread} onOpen={setPane} />
          {sent.filter(({ id }) => id === current).map(({ text }, at) => <p key={at} className="m-0 max-w-[80%] justify-self-end rounded-surface bg-raised px-4 py-2">{text}</p>)}
        </div></div>
        <div className="mx-auto w-full max-w-[50rem] px-4 pb-4">
          <div className="ui-focus-proxy flex items-end gap-1 rounded-surface bg-raised p-2">
            <IconButton label="Add"><PlusIcon size={16} /></IconButton>
            <textarea aria-label="Message" rows={1} value={draft} placeholder="Reply" onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }}
              className="ui-focus-delegate field-sizing-content min-w-0 flex-1 resize-none self-center border-0 bg-transparent px-1 py-0 font-sans text-chat text-ink placeholder:text-subtle" />
            <Button aria-label="Send message" variant={draft.trim() ? 'primary' : 'secondary'} className="size-control shrink-0 p-0!" disabled={!draft.trim()} onClick={send}><ArrowUpIcon size={16} /></Button>
          </div>
        </div>
      </section>
      {shown && <aside aria-label="Side pane" className="flex min-h-0 min-w-0 flex-col border-0 border-s border-solid border-line">
        <div className="rule-b flex min-h-11 items-center justify-between px-2"><span className="flex h-7 items-center gap-2 rounded-control bg-selected px-2 text-ui"><PullRequestIcon size={16} />Pull requests</span>
          <IconButton label="Close side pane" onClick={() => setPane(undefined)}><XIcon size={16} /></IconButton></div>
        <Pane key={`${shown.number} ${shown.state}`} state={states[shown.state].pane} host="github" as={{ id: `#${shown.number}`, title: shown.title, source: shown.source }}
          onBack={() => setPane(undefined)} onMerged={() => setState(shown.number, 'merged')} />
      </aside>}
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
