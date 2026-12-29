import { useThreadMotion } from './use-thread-motion';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger, ActionMenu, BranchIcon, Button, ChevronDownIcon, ChevronRightIcon,
  CircleXIcon, ComposeIcon, EllipsisIcon, FolderIcon, FolderOpenIcon, HoverCard, HoverCardContent, HoverCardTrigger, PlusIcon, GhostIcon,
  IconButton, LaptopIcon, MessageIcon, QuestionIcon, Spinner, Collapsible, CollapsiblePanel, CollapsibleTrigger, PlainButton,
  CornerDownLeftIcon,
} from '@yokai/ui';
import { plainMentions, agentProviderNames, changedFiles } from '@yokai/workbench-contract';
import type { AgentSessionView, Project } from '@yokai/workbench-contract';
import { useLayout } from '../../../app/layout-state';
import { SidebarAction, SidebarGroupHeading } from '../../../app/sidebar';
import { paths } from '../../../config/constants';
import { usePhone, workbenchClient, onPhone } from '../../../platform/client';
import { SearchLauncher } from '../../command-palette';
import { ContributionNav } from '../../extension-views';
import { NewProjectDialog, projectTitle, useProjects } from '../../projects';
import { Keys, useHint, useShortcut } from '../../shortcuts';
import { useAgentSnapshot } from '../data/agent-queries';
import { useSessionPreview } from '../preview-state';
import { sampleSessions, sessionThreads } from '../session-preview';
import type { HomeSessionId } from '../session-preview';
import { threadCommands, useThreadCommands } from '../thread-commands';
import type { ThreadCommand } from '../thread-commands';
import { useNow } from '../use-now';
import { isAsking, lastLine, threadActivity, threadAge, threadStatus } from '../thread-status';
import type { ThreadState } from '../thread-status';
import { AgentLogo } from './agent-logo';
import { PhoneThreads } from './phone-threads';
import { noProject, SidebarOptions } from './sidebar-options';
import { threadMenuItem } from './thread-menu';
import { callWords } from '../call-groups';
import { LineCounts } from './tool-row';

/** How many finished threads a project lists before the rest are behind Show more. */
const shown = 3;

/** Each status has its own shape, so its color is never the only sign. A finished thread has none. */
const statuses: Record<ThreadState, { word: string; color: string; mark: ReactNode }> = {
  needs: { word: 'Needs you', color: 'text-caution', mark: <QuestionIcon size={16} /> },
  failed: { word: 'Failed', color: 'text-danger', mark: <CircleXIcon size={16} /> },
  unread: { word: 'New reply', color: 'text-positive', mark: <MessageIcon size={16} /> },
  running: { word: 'Working', color: 'text-info', mark: <Spinner /> },
};
/** The order within a project, and which status a closed project shows. */
const urgency: (ThreadState | undefined)[] = ['needs', 'failed', 'unread', 'running', undefined];

/** Most urgent first, then the newest: threads are stored oldest first. */
function sorted(sessions: AgentSessionView[]) {
  const rank = (session: AgentSessionView) => urgency.indexOf(threadStatus(session)?.state);
  return [...sessions].sort((a, b) => rank(a) - rank(b) || (threadActivity(b) ?? 0) - (threadActivity(a) ?? 0));
}

function StatusMark({ state }: { state?: ThreadState }) {
  // A state that arrives while the row is in view pops in. The ones a list opens with do not.
  const [seen, setSeen] = useState({ state, arrived: false });
  if (seen.state !== state) setSeen({ state, arrived: Boolean(state) && state !== 'running' });
  return <span aria-hidden="true" data-status={state} className={`grid size-4 shrink-0 place-items-center${state ? ` ${statuses[state].color}` : ''}`}>
    {state && <span key={state} className={`grid place-items-center${seen.arrived ? ' ui-feedback' : ''}`}>{statuses[state].mark}</span>}
  </span>;
}

/** What the thread is doing or asking now, else its newest message. */
function threadLine(session: AgentSessionView, state: ThreadState | undefined) {
  const turn = session.turns.at(-1);
  if (state === 'needs') {
    const question = turn?.questions?.find(({ status }) => status === 'pending')?.questions[0]?.prompt;
    return turn?.approval?.status === 'pending' ? turn.approval.description : question;
  }
  if (state === 'failed') return turn?.error ?? lastLine(session);
  if (state === 'running') {
    const call = [...turn?.toolCalls ?? []].reverse().find(({ status }) => status === 'in_progress');
    if (!call) return turn?.response ? lastLine(session) : 'Thinking';
    const { verb, subject, purpose } = callWords(call);
    return subject && !purpose ? `${verb} ${subject}` : verb;
  }
  return lastLine(session);
}

interface RowProps {
  session: AgentSessionView;
  current: boolean;
  project?: string;
  age?: string;
  thread: ReturnType<typeof useThreadCommands>;
}

/** One line: the status, the name and the age. What the thread is doing is in the card that hovering opens. */
function ThreadRow({ session, current, project, age, thread }: RowProps) {
  const status = threadStatus(session);
  const turn = session.turns.at(-1);
  const last = turn?.response || (turn?.prompt && plainMentions(turn.prompt));
  const line = threadLine(session, status?.state);
  const step = turn?.status === 'running' ? (turn.plan?.findIndex((item) => item.status === 'in_progress') ?? -1) : -1;
  const files = turn?.patches?.length ? turn.patches : changedFiles(turn?.toolCalls ?? []);
  const counted = files.some(({ added }) => added !== undefined);
  const branch = session.worktree?.branch;

  return <li className="thread-row" data-thread={session.id}>
    <HoverCard delay={450} closeDelay={160}>
      <HoverCardTrigger render={<Link to={paths.home} search={{ session: session.id }} activeOptions={{ exact: true }} data-row=""
        aria-current={current ? 'page' : undefined} aria-description={status?.label} className="section-link section-item w-full">
        <StatusMark state={status?.state} />
        <span data-title="" className={`min-w-0 flex-1 truncate text-left${status ? ' text-ink' : ''}`}>{session.title}</span>
        {session.machine && <span role="img" aria-label={`On ${session.machine.name}`} title={`On ${session.machine.name}`}
          className="shrink-0 text-subtle"><LaptopIcon size={12} /></span>}
        {session.movedTo ? <span className="thread-meta">Moved</span> : session.machine?.state === 'offline' ? <span className="thread-meta">Offline</span>
          : age && <span aria-hidden="true" className="thread-meta">{age}</span>}
      </Link>} />
      <HoverCardContent>
        <div className="grid gap-2 px-3 py-2 text-xs">
          <p className="font-semibold wrap-anywhere">{session.title}</p>
          {status ? <p className="line-clamp-4 text-muted wrap-anywhere"><span className={statuses[status.state].color}>{statuses[status.state].word}</span>{line && ` · ${line}`}</p>
            : last && <p className="line-clamp-4 text-muted wrap-anywhere">{last}</p>}
          <div className="grid gap-1 text-subtle">
            <p className="flex min-w-0 items-center gap-1">
              <span aria-hidden="true" className="grid shrink-0 place-items-center">{session.provider === 'mock' ? <GhostIcon size={12} /> : <AgentLogo provider={session.provider} size={12} />}</span>
              <span className="min-w-0 truncate">{[agentProviderNames[session.provider], project, step >= 0 && `Step ${step + 1} of ${turn!.plan!.length}`].filter(Boolean).join(' · ')}</span>
            </p>
            {(branch || counted) && <p className="flex min-w-0 items-center gap-1">
              {branch && <><BranchIcon size={12} className="shrink-0" /><span className="min-w-0 truncate">{branch}</span></>}
              {counted && <LineCounts files={files} />}
            </p>}
          </div>
          {session.queued && <p className="rule-t line-clamp-2 pt-2 text-subtle wrap-anywhere">Queued: {plainMentions(session.queued)}</p>}
          {!isAsking(turn) && <Button variant="secondary" className="justify-self-start" onClick={() => thread.run(session, 'reply')}><CornerDownLeftIcon size={16} />Follow up</Button>}
        </div>
      </HoverCardContent>
    </HoverCard>
    <span className="thread-row-actions">
      <ActionMenu label={`Actions for ${session.title}`} hint="Thread actions" trigger={<EllipsisIcon size={16} />}
        items={threadCommands(session).map((command) => threadMenuItem(session, command, thread))}
        onAction={(value) => thread.run(session, value as ThreadCommand)} />
    </span>
  </li>;
}

function Group({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  return <section aria-label={label}>
    <SidebarGroupHeading action={action}>{label}</SidebarGroupHeading>
    {children}
  </section>;
}

function ProjectDetails({ project, title, threadCount, current, onOpenOverview }: {
  project: Project; title: string; threadCount: number; current: boolean; onOpenOverview(): void;
}) {
  return <section aria-label={`${title} details`} className="text-xs">
    <div className="flex items-start justify-between gap-2 px-3 py-2">
      <h4 className="min-w-0 wrap-anywhere text-ui font-semibold leading-5">{project.name}</h4>
      <span className="shrink-0 rounded-control bg-raised px-2 py-0.5 text-muted tabular-nums">
        {threadCount} {threadCount === 1 ? 'thread' : 'threads'}
      </span>
    </div>
    <div className="rule-t px-3 py-2">
      <h5 className="mb-1 font-medium text-muted">Source folders · {project.folders.length}</h5>
      <ul className="grid gap-0.5" role="list">
        {project.folders.map((folder) => <li key={folder.id} className="flex items-start gap-2 py-0.5">
          <FolderIcon size={16} className="mt-0.5 shrink-0 text-muted" />
          <span className="min-w-0 wrap-anywhere">
            {folder.name}
            {folder.parent && <span className="text-muted"> · {folder.parent}</span>}
          </span>
        </li>)}
      </ul>
    </div>
    <div className="rule-t p-1">
      <Link to={paths.home} search={{ project: project.id }} activeOptions={{ exact: true }}
        aria-label={`Open ${title} overview`} aria-current={current ? 'page' : undefined}
        className="section-link text-xs" onClick={onOpenOverview}>
        Open project overview
      </Link>
    </div>
  </section>;
}

function ProjectThreadGroup({ project, title, threadCount, threads, open, active, overview, sessionId, row, onNewThread, children }: {
  /** Absent for the threads that belong to no project. */
  project?: Project;
  title: string; threadCount: number;
  /** The threads listed here, in order: Pinned already lists the others. */
  threads: AgentSessionView[];
  open: boolean; active: boolean; overview: boolean; sessionId?: HomeSessionId;
  row(session: AgentSessionView): ReactNode;
  onNewThread?(): void;
  children?: ReactNode;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [all, setAll] = useState(false);
  const top = threads[0] && threadStatus(threads[0])?.state;
  const recent = new Set(threads.filter((session) => !threadStatus(session)).slice(0, shown));
  // A thread with a status is never behind Show more, nor is the one that is open.
  const brief = threads.filter((session) => threadStatus(session) || recent.has(session) || session.id === sessionId);
  const hidden = threads.length - brief.length;
  const toggle = <AccordionTrigger type="button" data-active-project={active} data-row="" aria-description={!open && top ? statuses[top].word : undefined}
    className="section-link w-full text-left data-[active-project=true]:font-semibold after:hidden!">
    {/* Closed, a project carries the most urgent status inside it. */}
    {open ? <FolderOpenIcon size={16} className="shrink-0" /> : top ? <StatusMark state={top} /> : <FolderIcon size={16} className="shrink-0" />}
    <span className="min-w-0 flex-1 truncate">{title}</span>
    {!open && threads.length > 0 && <span aria-hidden="true" className="thread-meta font-normal">{threads.length}</span>}
  </AccordionTrigger>;
  return <AccordionItem value={project?.id ?? noProject} role="group" aria-label={title} className="border-b-0 pb-2">
    <div className="thread-row min-w-0">
      {project ? <HoverCard open={detailsOpen} onOpenChange={setDetailsOpen} delay={220} closeDelay={160}>
        <AccordionHeader className="min-w-0 flex-1"><HoverCardTrigger render={toggle} /></AccordionHeader>
        <HoverCardContent>
          <ProjectDetails project={project} title={title} threadCount={threadCount}
            current={overview} onOpenOverview={() => setDetailsOpen(false)} />
        </HoverCardContent>
      </HoverCard> : <AccordionHeader className="min-w-0 flex-1">{toggle}</AccordionHeader>}
      {onNewThread && <span className="thread-row-actions">
        <IconButton label={`New thread in ${title}`} onClick={onNewThread}><PlusIcon size={16} /></IconButton>
      </span>}
    </div>
    <AccordionPanel className="pt-0.5 pb-0">
      {(threads.length > 0 || children) && <ul role="list" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{(all ? threads : brief).map(row)}{children}</ul>}
      {threadCount === 0 && !children && <p className="py-1 ps-8 text-xs text-subtle">No threads yet</p>}
      {hidden > 0 && <PlainButton data-row="" className="section-link section-item w-full ps-8 text-xs" onClick={() => setAll(!all)}>
        {all ? 'Show less' : `Show ${hidden} more`}
      </PlainButton>}
    </AccordionPanel>
  </AccordionItem>;
}

interface NavigationProps {
  sessionId?: HomeSessionId;
  projectId?: string;
  sessions: AgentSessionView[];
  projects: Project[];
  projectsError?: Error | null;
}

/** The threads and projects: a phone's left room, or the desktop's sidebar. */
export function SessionNavigation(props: NavigationProps) {
  return usePhone() ? <PhoneThreads {...props} /> : <SidebarNavigation {...props} />;
}

function SidebarNavigation({ sessionId, sessions, projects, projectId, projectsError }: NavigationProps) {
  const navigate = useNavigate();
  const desktop = workbenchClient.mode === 'desktop';
  const now = useNow();
  const thread = useThreadCommands();
  const sort = useLayout((state) => state.sidebarSort);
  const projectExpansion = useSessionPreview((state) => state.projectExpansion);
  const setProjectExpansion = useSessionPreview((state) => state.setProjectExpansion);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const live = sessions.filter(({ archived }) => !archived);
  const archived = sessions.filter((session) => session.archived);
  const knownProjects = new Set(projects.map(({ id }) => id));
  const projectName = (session: AgentSessionView) => projects.find(({ id }) => id === session.projectId)?.name;
  const age = (session: AgentSessionView) => {
    const at = threadActivity(session);
    return at === undefined ? undefined : threadAge(at, now);
  };
  const selected = sessions.find(({ id }) => id === sessionId);
  const activeProjectId = projectId ?? (selected?.projectId && knownProjects.has(selected.projectId) ? selected.projectId : undefined);
  const groupIds = [...projects.map(({ id }) => id), noProject];
  const openGroups = groupIds.filter((id) => projectExpansion[id] ?? true);

  const found = sorted(live);
  const pinned = found.filter((session) => session.pinned);
  const inProject = (id: string) => found.filter((session) => !session.pinned && session.projectId === id);
  const standalone = found.filter(({ pinned, projectId }) => !pinned && (!projectId || !knownProjects.has(projectId)));
  const recent = [...found].sort((a, b) => (threadActivity(b) ?? 0) - (threadActivity(a) ?? 0));

  const newThread = (project = activeProjectId) => { void navigate({
    to: paths.home, search: (current) => current.session === 'new' && current.project === project ? current
      : { session: 'new', project, agent: selected?.provider },
  }); };
  // The order the sidebar lists them in.
  const ordered: HomeSessionId[] = [
    ...(sort === 'recent' ? recent : [
      ...pinned, ...(desktop ? projects.flatMap(({ id }) => inProject(id)) : []), ...standalone,
    ]).map(({ id }) => id),
    ...(desktop ? [] : sessionThreads),
  ];
  const threadList = useThreadMotion(JSON.stringify([sort, ordered, pinned.length]), JSON.stringify([openGroups, archiveOpen]));
  const openThread = (id: HomeSessionId) => { void navigate({ to: paths.home, search: { session: id } }); };
  function step(by: 1 | -1) {
    const at = sessionId ? ordered.indexOf(sessionId) : -1;
    const id = ordered[at < 0 ? (by > 0 ? 0 : ordered.length - 1) : (at + by + ordered.length) % ordered.length];
    if (id) openThread(id);
  }
  useShortcut('thread.new', () => newThread());
  useShortcut('thread.previous', ordered.length ? () => step(-1) : undefined);
  useShortcut('thread.next', ordered.length ? () => step(1) : undefined);
  const newHint = useHint('thread.new');

  /** A thread key acts on the row whose menu is open, else the focused row, else the open thread. */
  function onTarget(command: ThreadCommand) {
    const marked = document.querySelector('.thread-row:has([data-popup-open], [data-open])[data-thread]')
      ?? document.activeElement?.closest('[data-thread]');
    const id = marked?.getAttribute('data-thread') ?? sessionId;
    const session = sessions.find((item) => item.id === id);
    if (!session) return;
    if (document.querySelector('[role="menu"]')) document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    thread.run(session, command);
  }
  const has = sessions.length > 0;
  useShortcut('thread.reply', has ? () => onTarget('reply') : undefined);
  useShortcut('thread.rename', has ? () => onTarget('rename') : undefined);
  useShortcut('thread.pin', has ? () => onTarget('pin') : undefined);
  useShortcut('thread.unread', has ? () => onTarget('unread') : undefined);
  useShortcut('thread.archive', has ? () => onTarget('archive') : undefined);
  useShortcut('thread.delete', has ? () => onTarget('delete') : undefined);

  const row = (session: AgentSessionView) => <ThreadRow key={session.id} session={session} current={session.id === sessionId}
    project={projectName(session)} age={age(session)} thread={thread} />;
  const list = (items: AgentSessionView[], children?: ReactNode) =>
    <ul role="list" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{items.map(row)}{children}</ul>;
  const samples = desktop ? null : sessionThreads.map((id) => <li key={id}>
    <Link to={paths.home} search={{ session: id }} activeOptions={{ exact: true }} data-row="" aria-current={id === sessionId ? 'page' : undefined}
      className="section-link section-item w-full"><StatusMark /><span className="min-w-0 flex-1 truncate">{sampleSessions[id].title}</span></Link>
  </li>);

  // One of them, on whichever heading leads the list, as it also holds the sidebar's shortcuts.
  const options = !onPhone() && <SidebarOptions />;

  return <>
    <div className="sidebar-fixed">
      <SidebarAction data-row="" icon={<ComposeIcon size={16} />} aria-label="New thread" aria-keyshortcuts={newHint.aria} onClick={() => newThread()}>
        <span className="flex items-center justify-between gap-2">New thread<Keys id="thread.new" /></span>
      </SidebarAction>
      <SearchLauncher />
    </div>
    <div ref={threadList} className="context-sidebar-content relative">
      {sort === 'recent' ? <Group label="Recent" action={options}>{list(recent, samples)}</Group> : <>
        {pinned.length > 0 && <Group label="Pinned">{list(pinned)}</Group>}
        <Group label="Projects" action={<span className="flex shrink-0 items-center">
          {options}
          {desktop && <NewProjectDialog onCreated={(project) => { void navigate({ to: paths.home, search: { project: project.id } }); }} />}
        </span>}>
          {projectsError && <p className="px-2 py-1 text-xs text-subtle">Not available</p>}
          <Accordion multiple value={openGroups} className="border-t-0" onValueChange={(value) => {
            setProjectExpansion(Object.fromEntries(groupIds.filter((id) => value.includes(id) !== openGroups.includes(id)).map((id) => [id, value.includes(id)])));
          }}>
            {desktop && projects.map((project) => {
              const threads = inProject(project.id);
              return <ProjectThreadGroup key={project.id} project={project} title={projectTitle(project, projects)}
                threadCount={live.filter((item) => item.projectId === project.id).length} threads={threads} open={openGroups.includes(project.id)}
                active={activeProjectId === project.id} overview={projectId === project.id && !sessionId} sessionId={sessionId}
                row={row} onNewThread={() => newThread(project.id)} />;
            })}
            <ProjectThreadGroup title="No project" threadCount={standalone.length} threads={standalone}
              open={openGroups.includes(noProject)} active={false} overview={false} sessionId={sessionId} row={row}>{samples}</ProjectThreadGroup>
          </Accordion>
        </Group>
      </>}
      <ContributionNav />
      {archived.length > 0 && <Collapsible open={archiveOpen} onOpenChange={setArchiveOpen} render={<section aria-label="Archived threads" />} className="pt-3">
        <CollapsibleTrigger data-row="" className="section-link section-item w-full font-normal after:hidden">
          <span className="grid w-4 shrink-0 place-items-center">{archiveOpen ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}</span>
          <span className="min-w-0 flex-1 text-left">Archived</span><span aria-hidden="true" className="thread-meta">{archived.length}</span>
        </CollapsibleTrigger>
        <CollapsiblePanel>{list(archived)}</CollapsiblePanel>
      </Collapsible>}
    </div>
  </>;
}

/** The Home sidebar for pages that hold no session of their own. */
export function HomeSidebar() {
  const agents = useAgentSnapshot();
  const projects = useProjects();
  return <SessionNavigation sessions={agents.data?.sessions ?? []} projects={projects.data ?? []} projectsError={projects.error} />;
}
