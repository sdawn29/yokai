// new-thread: what a new thread offers before the first message. The composer is the app's own.
// A · Pick up, picked from three: the box in the middle and, under it, only what was left open. With no project that is every project's.
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '../../../../apps/web/node_modules/@tanstack/react-query/build/modern/index.js';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '../../../../apps/web/node_modules/@tanstack/react-router/dist/esm/index.js';
import { WatchingYokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import { fieldEnd } from '../../../../apps/web/src/features/sessions/components/composer-lines';
import type { Fact } from '../../../../apps/web/src/features/sessions/components/composer-status';
import { ModelPicker } from '../../../../apps/web/src/features/sessions/components/model-picker';
import { SessionComposer } from '../../../../apps/web/src/features/sessions/components/session-composer';
import {
  BaseButton, BranchIcon, ComposeIcon, Keycaps, LaptopIcon, PageGroup, PlainButton, Segments, Tooltip, WhereChoices, WorktreeIcon,
} from '../../src';
import type { WhereView } from '../../src';
import { agents, earlier, longProject, projects as allProjects, waitingIcons } from './data';
import type { Project } from './data';
import './style.css';

const states = [{ value: 'normal', label: 'Normal' }, { value: 'none', label: 'No project' }, { value: 'clean', label: 'Nothing open' },
  { value: 'first', label: 'First run' }, { value: 'long', label: 'Long text' }, { value: 'failed', label: 'Failed' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type State = (typeof states)[number]['value'];

function Row({ icon, title, project, fact, onClick }: { icon: ReactNode; title: string; project?: string; fact?: ReactNode; onClick(): void }) {
  return <li className="flex min-w-0">
    <PlainButton data-start="" title={title} onClick={onClick} className="ui-list-link min-h-9 flex-1 text-start text-ui">
      <span aria-hidden="true" className="grid shrink-0 text-muted">{icon}</span>
      <span className="min-w-0 truncate">{title}</span>
      {project && <span className="max-w-40 min-w-0 truncate text-xs text-subtle">{project}</span>}
      <span className="ms-auto shrink-0 text-xs text-subtle">{fact}</span>
    </PlainButton>
  </li>;
}

function Subject({ state, say }: { state: State; say(text: string): void }) {
  const first = state === 'first';
  const projects = first ? [] : state === 'long' ? [longProject, ...allProjects] : allProjects;
  const [projectId, setProjectId] = useState(state === 'none' || first ? undefined : projects[0]!.id);
  const found = projects.find(({ id }) => id === projectId);
  const project: Project | undefined = found && state === 'clean' ? { ...found, waiting: [], changes: 0 } : found;
  const [draft, setDraft] = useState(state === 'failed' ? 'Add a gift card field to the checkout' : '');
  const [started, setStarted] = useState<string>();
  const [failed, setFailed] = useState(state === 'failed');
  const [view, setView] = useState<WhereView>();
  const [worktree, setWorktree] = useState(state === 'failed');
  const [branch, setBranch] = useState<string>();
  const [access, setAccess] = useState<'ask' | 'edits' | 'auto' | 'full'>('ask');
  const [plan, setPlan] = useState(false);
  const [model, setModel] = useState('claude:opus');
  const page = useRef<HTMLDivElement>(null);
  const field = () => page.current?.querySelector<HTMLDivElement>('.composer-field');
  const writing = Boolean(draft.trim());

  function write(text: string) {
    setDraft(text);
    requestAnimationFrame(() => { const input = field(); if (input) fieldEnd(input); });
  }
  function start(stay: boolean) {
    if (!writing) return;
    setFailed(false);
    const title = draft.trim();
    setDraft('');
    if (stay) { setStarted(title); requestAnimationFrame(() => field()?.focus()); } else say('Starts the thread and opens it');
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && writing) {
      event.preventDefault(); event.stopPropagation();
      return start(true);
    }
    if (writing || event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...page.current!.querySelectorAll<HTMLElement>('[data-start]')];
    const at = items.indexOf(event.target as HTMLElement);
    const inField = Boolean((event.target as Element).closest('.composer-field'));
    if (at < 0 && !(inField && event.key === 'ArrowDown')) return;
    event.preventDefault(); event.stopPropagation();
    if (at === 0 && event.key === 'ArrowUp') field()?.focus();
    else items[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  }

  // With no project it is what is open in any of them, and choosing one chooses its project.
  const open = (project ? [project] : projects).flatMap((from) => from.waiting.map((item) => ({ ...item, from })));
  const pickUp = ({ from, prompt, title }: (typeof open)[number]) => {
    if (!prompt) return say(`Opens the thread ${title}`);
    if (from.id !== projectId) { setProjectId(from.id); setBranch(undefined); }
    write(prompt);
  };

  const facts: Fact[] = [
    ...(first ? [{ id: 'model', tone: 'info' as const, text: 'Set up an agent to start.', actions: [{ label: 'Set up', run: () => say('Opens Settings, Providers') }] }] : []),
    ...(failed ? [{ id: 'create', tone: 'danger' as const, text: 'Git could not create the worktree. The disk is full.' }] : []),
    ...(started ? [{ id: 'started', tone: 'info' as const, name: 'Started', text: started, actions: [{ label: 'Open', name: 'Open the started thread', run: () => say(`Opens the thread ${started}`) }],
      remove: { label: 'Dismiss', run: () => setStarted(undefined) } }] : []),
  ];
  const branchName = branch ?? project?.branch;
  const composer = <SessionComposer draft={draft} onDraft={setDraft} onSend={() => start(false)} disabled={first} limit={32_000} focusOnMount
    placeholder={plan ? 'Describe what to plan' : 'Describe a task'} facts={facts} history={earlier.map(({ text }) => text)}
    attachments={{ items: [], onChange: () => say('Attaches the file') }}
    slash={{ canChooseModel: !first, canChooseProject: true }} openProject={() => setView('project')}
    plan={first ? undefined : { active: plan, onChange: setPlan }}
    access={first ? undefined : { value: access as never, asks: [], onChange: (level) => setAccess(level as never) }}
    where={writing && !first && <Tooltip text="Start it and stay here"><BaseButton type="button" aria-keyshortcuts="Meta+Enter" className="ui-chip ui-press shrink-0 hover:bg-raised hover:text-ink" onClick={() => start(true)}>
      <ComposeIcon size={16} /><span className="ui-chip-words">Start and write another</span><Keycaps keys="⌘ ↵" /></BaseButton></Tooltip>}
    setup={<WhereChoices view={view} onView={setView} project={{ name: project?.name ?? 'No project', projects, value: projectId,
      onChoose: (id) => { setProjectId(id); setBranch(undefined); }, onCreate: () => say('Opens New project') }}
      place={project && { icon: worktree ? <WorktreeIcon size={16} /> : <LaptopIcon size={16} />, title: worktree ? 'New worktree' : 'Local', onChoose: (value) => setWorktree(value === 'worktree'), items: [
        { value: 'local', label: 'Local', detail: 'Edits your files', icon: <LaptopIcon size={16} />, current: !worktree },
        { value: 'worktree', label: 'New worktree', detail: 'A copy on its own branch', icon: <WorktreeIcon size={16} />, current: worktree }] }}
      branch={project && !worktree ? { icon: <BranchIcon size={16} />, title: branchName! } : undefined}
      folders={project && [{ value: project.id, name: project.name, branch: branchName, changes: project.changes }]}
      branches={['main', project?.branch ?? 'main', 'fix/cart-total'].filter((name, index, all) => all.indexOf(name) === index).map((name) => ({ name, remote: false, current: name === branchName }))}
      onPick={(_, picked) => setBranch(picked.name)} onCreate={(_, name) => setBranch(name)} />}
    options={!first && <ModelPicker agents={agents as never} value={model} settings={{ effort: 'high' }} onConfigureChange={() => undefined} onValueChange={setModel} />} />;

  const heading = project ? `What’s next in ${project.name}?` : first ? 'Welcome to Yokai' : 'What’s next?';
  const welcome = <div className="welcome-mark flex min-h-28 flex-col items-center justify-end gap-2 px-4 pb-6 text-center">
    <WatchingYokaiMark size={40} /><h2 className="ui-page-title wrap-anywhere">{heading}</h2></div>;
  // They leave while you write, and keep their room so that the box does not move.
  const quiet = `transition-opacity duration-150 ${writing ? 'pointer-events-none opacity-0' : ''}`;

  return <div ref={page} onKeyDownCapture={keys} className="@container flex h-full min-h-0 flex-col">
    <div className="flex h-[32%] min-h-28 shrink-0 flex-col justify-end">{welcome}</div>
    {composer}
    <div inert={writing} className={`min-h-0 flex-1 overflow-y-auto ${quiet}`} data-no-scrollbar="">
      {open.length > 0 && <div className="conversation-column pt-3 pb-6">
        <PageGroup id="pick-up" label="Pick up"><ul role="list" className="ui-list min-w-0 overflow-hidden">{open.map((item) =>
          <Row key={item.id} icon={waitingIcons[item.kind]} title={item.title} project={project ? undefined : item.from.name} fact={item.fact} onClick={() => pickUp(item)} />)}</ul></PageGroup>
      </div>}
    </div>
  </div>;
}

function App() {
  const [state, setState] = useState<State>('normal');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [said, setSaid] = useState('');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <span role="status" className="me-auto min-w-0 truncate text-xs text-subtle">{said}</span>
      <Segments label="State" value={state} options={states} onChange={(next) => { setState(next); setSaid(''); }} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="h-full max-w-full min-w-80 resize-x overflow-hidden"><Subject key={state} state={state} say={setSaid} /></div>
  </main>;
}

const router = createRouter({ routeTree: createRootRoute({ component: App, notFoundComponent: App }), history: createMemoryHistory() });
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router as never} /></QueryClientProvider>);
