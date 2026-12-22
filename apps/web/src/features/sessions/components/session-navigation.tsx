import { useThreadMotion } from './use-thread-motion';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger, ActionMenu, BlocksIcon, Button, ChevronDownIcon,
  ChevronRightIcon, CircleDashedIcon, CircleIcon, CircleXIcon, ComposeIcon, EllipsisIcon, FolderIcon, FolderOpenIcon, BellIcon, BellOffIcon,
  ClockIcon, CollapseIcon, ExpandIcon, HoverCard, HoverCardContent, HoverCardTrigger, PanelLeftOpenIcon, PinIcon, PlusIcon, SlidersIcon,
  TriangleAlertIcon, WrenchIcon, EyeIcon, MoveIcon, CommandIcon, IconButton } from '@yokai/ui';
import { plainMentions, agentProviderNames } from '@yokai/workbench-contract';
import type { AgentSessionView, Project } from '@yokai/workbench-contract';
import { useLayout } from '../../../app/layout-state';
import type { PeekTrigger } from '../../../app/layout-state';
import { SidebarAction, SidebarGroupHeading } from '../../../app/sidebar';
import { paths, sidebarWidthChoices } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { SearchLauncher } from '../../command-palette';
import { ContributionNav } from '../../extension-views';
import { NewProjectDialog, projectFolderLabel, useProjects } from '../../projects';
import { Keys, useHint, useShortcut } from '../../shortcuts';
import { useAgentSnapshot } from '../data/agent-queries';
import { useSessionPreview } from '../preview-state';
import { sampleSessions, sessionThreads } from '../session-preview';
import type { HomeSessionId } from '../session-preview';
import { useThreadCommands } from '../thread-commands';
import type { ThreadCommand } from '../thread-commands';
import { isAsking, threadActivity, threadAge, threadStates, threadStatus } from '../thread-status';
import type { ThreadState } from '../thread-status';
import { threadMenuItem } from './thread-menu';

const marks: Record<ThreadState, { Shape: typeof CircleIcon; color: string }> = {
  needs: { Shape: TriangleAlertIcon, color: 'text-caution' },
  failed: { Shape: CircleXIcon, color: 'text-danger' },
  running: { Shape: CircleDashedIcon, color: 'text-info' },
  unread: { Shape: CircleIcon, color: 'fill-current text-muted' },
};
const shown = 5;
const next = <Value,>(values: readonly Value[], value: Value) => values[(values.indexOf(value) + 1) % values.length]!;
const widthNames = ['narrow', 'regular', 'wide'] as const;
const widthIcons = { narrow: <CollapseIcon size={16} />, regular: <PanelLeftOpenIcon size={16} />, wide: <ExpandIcon size={16} /> };
const triggerIcons: Record<PeekTrigger, ReactNode> = { edge: <MoveIcon size={16} />, button: <PanelLeftOpenIcon size={16} />, keys: <CommandIcon size={16} /> };
const triggerNames: Record<PeekTrigger, string> = { edge: 'Edge and button', button: 'Button only', keys: 'Keyboard only' };

function Mark({ state }: { state: ThreadState }) {
  const { Shape, color } = marks[state];
  return <Shape key={state} size={16} className={`ui-feedback ${color}`} />;
}

/** Re-reads ages once a minute. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

interface RowProps {
  session: AgentSessionView;
  current: boolean;
  meta?: string;
  project?: string;
  thread: ReturnType<typeof useThreadCommands>;
}

function ThreadRow({ session, current, meta, project, thread }: RowProps) {
  const status = threadStatus(session);
  const turn = session.turns.at(-1);
  const last = turn?.response || (turn?.prompt && plainMentions(turn.prompt));
  const commands: ThreadCommand[] = ['reply', 'rename', 'pin', 'unread', 'archive', 'delete'];

  return <li className="thread-row" data-thread={session.id}>
    <HoverCard delay={450} closeDelay={160}>
      <HoverCardTrigger render={<Link to={paths.home} search={{ session: session.id }} activeOptions={{ exact: true }} data-row=""
        aria-current={current ? 'page' : undefined} aria-description={status?.label} className="section-link section-item w-full">
        <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center">
          {status ? <Mark state={status.state} /> : session.pinned && <PinIcon size={16} className="text-subtle" />}
        </span>
        <span className={`min-w-0 flex-1 truncate text-left${status ? ' text-ink' : ''}`}>{session.title}</span>
        {meta && <span aria-hidden="true" className="thread-meta">{meta}</span>}
      </Link>} />
      <HoverCardContent>
        <div className="px-3 py-2 text-xs">
          <p className="font-semibold wrap-anywhere">{session.title}</p>
          <p className="mt-0.5 text-subtle">{agentProviderNames[session.provider]}{project && ` · ${project}`}</p>
          {last && <p className="mt-2 line-clamp-4 text-muted wrap-anywhere">{last}</p>}
          {session.queued && <p className="rule-t mt-2 pt-2 text-subtle">{session.queued.length} queued</p>}
          {!isAsking(turn) && <Button variant="secondary" className="mt-2" onClick={() => thread.run(session, 'reply')}>Follow up</Button>}
        </div>
      </HoverCardContent>
    </HoverCard>
    <span className="thread-row-actions">
      <ActionMenu label={`Actions for ${session.title}`} hint="Thread actions" trigger={<EllipsisIcon size={16} />}
        items={commands.map((command) => threadMenuItem(session, command, thread))}
        onAction={(value) => thread.run(session, value as ThreadCommand)} />
    </span>
  </li>;
}

function Group({ label, count, action, children }: { label: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return <section aria-label={label}>
    <SidebarGroupHeading action={action ?? <span className="ui-group-label">{count}</span>}>{label}</SidebarGroupHeading>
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

function ProjectThreadGroup({ project, title, threads, rest, open, active, overview, row, onNewThread }: {
  project: Project; title: string; threads: AgentSessionView[];
  /** The threads listed here: those no group above already lists. */
  rest: AgentSessionView[];
  open: boolean; active: boolean; overview: boolean;
  row(session: AgentSessionView): ReactNode;
  onNewThread(): void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [all, setAll] = useState(false);
  const top = threadStates.find((state) => threads.some((session) => threadStatus(session)?.state === state));
  return <AccordionItem value={project.id} role="group" aria-label={title} className="mt-0.5 border-b-0">
    <div className="thread-row min-w-0 pb-0.5">
      <HoverCard open={detailsOpen} onOpenChange={setDetailsOpen} delay={220} closeDelay={160}>
        <AccordionHeader className="min-w-0 flex-1">
          <HoverCardTrigger render={
            <AccordionTrigger type="button" data-active-project={active} data-row=""
              className="section-link w-full text-left data-[active-project=true]:font-semibold [&>svg:last-child]:hidden">
              {open ? <FolderOpenIcon size={16} className="shrink-0" /> : <FolderIcon size={16} className="shrink-0" />}
              <span className="min-w-0 flex-1 truncate">{title}</span>
              {!open && top && <span aria-hidden="true" className="grid shrink-0 place-items-center"><Mark state={top} /></span>}
            </AccordionTrigger>
          } />
        </AccordionHeader>
        <HoverCardContent>
          <ProjectDetails project={project} title={title} threadCount={threads.length}
            current={overview} onOpenOverview={() => setDetailsOpen(false)} />
        </HoverCardContent>
      </HoverCard>
      <span className="thread-row-actions">
        <IconButton label={`New thread in ${title}`} onClick={onNewThread}><PlusIcon size={16} /></IconButton>
      </span>
    </div>
    <AccordionPanel className="pb-0">
      {rest.length > 0 && <ul role="list" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{(all ? rest : rest.slice(0, shown)).map(row)}</ul>}
      {threads.length === 0 && <p className="py-1 ps-8 text-xs text-subtle">No threads yet</p>}
      {rest.length > shown && <button type="button" data-row="" className="section-link section-item w-full ps-8 text-xs" onClick={() => setAll(!all)}>
        {all ? 'Show less' : `Show ${rest.length - shown} more`}
      </button>}
    </AccordionPanel>
  </AccordionItem>;
}

export function SessionNavigation({ sessionId, sessions, projects, projectId, projectsError }: {
  sessionId?: HomeSessionId;
  projectId?: string;
  sessions: AgentSessionView[];
  projects: Project[];
  projectsError?: Error | null;
}) {
  const navigate = useNavigate();
  const desktop = workbenchClient.mode === 'desktop';
  const now = useNow();
  const thread = useThreadCommands();
  const sort = useLayout((state) => state.sidebarSort);
  const peekTrigger = useLayout((state) => state.peekTrigger);
  const alerts = useLayout((state) => state.sidebarAlerts);
  const quiet = useLayout((state) => state.doNotDisturb);
  const width = useLayout((state) => state.sidebarWidths.left);
  const setOptions = useLayout((state) => state.setSidebarOptions);
  const setWidth = useLayout((state) => state.setSidebarWidth);
  const projectExpansion = useSessionPreview((state) => state.projectExpansion);
  const setProjectExpansion = useSessionPreview((state) => state.setProjectExpansion);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const live = sessions.filter(({ archived }) => !archived);
  const archived = sessions.filter((session) => session.archived);
  const knownProjects = new Set(projects.map(({ id }) => id));
  const projectTitle = (project: Project) => {
    const duplicate = projects.some((item) => item.id !== project.id && item.name === project.name);
    const folder = project.folders[0];
    return duplicate && folder ? project.name + ' · ' + projectFolderLabel(folder) : project.name;
  };
  const projectName = (session: AgentSessionView) => projects.find(({ id }) => id === session.projectId)?.name;
  const age = (session: AgentSessionView) => {
    const at = threadActivity(session);
    return at === undefined ? undefined : threadAge(at, now);
  };
  const selected = sessions.find(({ id }) => id === sessionId);
  const activeProjectId = projectId ?? (selected?.projectId && knownProjects.has(selected.projectId) ? selected.projectId : undefined);
  const isOpen = (id: string) => projectExpansion[id] ?? true;
  const openProjects = projects.filter(({ id }) => isOpen(id)).map(({ id }) => id);

  const needs = live.filter((session) => ['needs', 'failed'].includes(threadStatus(session)?.state ?? ''));
  const pinned = live.filter((session) => session.pinned && !needs.includes(session));
  const rest = live.filter((session) => !needs.includes(session) && !pinned.includes(session));
  const standalone = rest.filter(({ projectId }) => !projectId || !knownProjects.has(projectId));
  const recent = [...live].sort((a, b) => (threadActivity(b) ?? 0) - (threadActivity(a) ?? 0));

  const newThread = (project = activeProjectId) => { void navigate({
    to: paths.home, search: (current) => current.session === 'new' && current.project === project ? current
      : { session: 'new', project, agent: selected?.provider },
  }); };
  // The order the sidebar lists them in.
  const ordered: HomeSessionId[] = [
    ...(sort === 'recent' ? recent : [
      ...needs, ...pinned,
      ...(desktop ? projects.flatMap((project) => rest.filter((item) => item.projectId === project.id)) : []),
      ...standalone,
    ]).map(({ id }) => id),
    ...(desktop ? [] : sessionThreads),
  ];
  const threadList = useThreadMotion(JSON.stringify([sort, ordered, needs.length, pinned.length, openProjects, archiveOpen]));
  function step(by: 1 | -1) {
    const at = sessionId ? ordered.indexOf(sessionId) : -1;
    const id = ordered[at < 0 ? (by > 0 ? 0 : ordered.length - 1) : (at + by + ordered.length) % ordered.length];
    if (id) void navigate({ to: paths.home, search: { session: id } });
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

  const currentWidth = widthNames.find((name) => sidebarWidthChoices[name] === width) ?? (width === undefined ? 'regular' : undefined);
  const chooseWidth = (name: typeof widthNames[number]) => setWidth('left', sidebarWidthChoices[name]);
  const allShut = projects.length > 0 && openProjects.length === 0;
  const optionRuns = {
    recent: () => setOptions({ sidebarSort: sort === 'recent' ? 'projects' : 'recent' }),
    // The two settings with choices step to the next one from the keyboard.
    peek: () => setOptions({ peekTrigger: next(Object.keys(triggerNames) as PeekTrigger[], peekTrigger) }),
    width: () => chooseWidth(next(widthNames, currentWidth ?? 'wide')),
    collapse: () => setProjectExpansion(Object.fromEntries(projects.map(({ id }) => [id, allShut]))),
    alerts: () => setOptions({ sidebarAlerts: !alerts }),
    quiet: () => setOptions({ doNotDisturb: !quiet }),
  };
  useShortcut('sidebar.sortRecent', optionRuns.recent);
  useShortcut('sidebar.peekMode', optionRuns.peek);
  useShortcut('sidebar.width', optionRuns.width);
  useShortcut('sidebar.collapseAll', projects.length ? optionRuns.collapse : undefined);
  useShortcut('sidebar.alerts', optionRuns.alerts);
  useShortcut('sidebar.quiet', optionRuns.quiet);
  const hints = {
    recent: useHint('sidebar.sortRecent').text, peek: useHint('sidebar.peekMode').text, width: useHint('sidebar.width').text,
    collapse: useHint('sidebar.collapseAll').text, alerts: useHint('sidebar.alerts').text, quiet: useHint('sidebar.quiet').text,
  };

  const options = <ActionMenu label="Sidebar options" trigger={<SlidersIcon size={16} />}
    onAction={(value) => optionRuns[value as keyof typeof optionRuns]?.()} items={[
      { value: 'recent', label: 'Sort by recent', shortcut: hints.recent, icon: <ClockIcon size={16} />, checked: sort === 'recent' },
      { value: 'peek', label: 'Peek', shortcut: hints.peek, icon: <EyeIcon size={16} />, choices: {
        value: peekTrigger, onChoose: (value) => setOptions({ peekTrigger: value as PeekTrigger }),
        options: (Object.keys(triggerNames) as PeekTrigger[]).map((value) => ({ value, label: triggerNames[value], icon: triggerIcons[value], tone: 'neutral' as const })),
      } },
      { value: 'width', label: 'Width', shortcut: hints.width, icon: <ExpandIcon size={16} />, choices: {
        value: currentWidth ?? '', onChoose: (value) => chooseWidth(value as typeof widthNames[number]),
        options: widthNames.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1), icon: widthIcons[value], tone: 'neutral' as const })),
      } },
      { value: 'collapse', label: allShut ? 'Expand all projects' : 'Collapse all projects', shortcut: hints.collapse, icon: <FolderIcon size={16} />, disabled: !projects.length },
      { value: 'alerts', label: 'Alerts while hidden', shortcut: hints.alerts, icon: <BellIcon size={16} />, checked: alerts, separated: true },
      { value: 'quiet', label: 'Do not disturb', shortcut: hints.quiet, icon: <BellOffIcon size={16} />, checked: quiet },
    ]} />;

  const row = (meta: (session: AgentSessionView) => string | undefined) => (session: AgentSessionView) =>
    <ThreadRow key={session.id} session={session} current={session.id === sessionId} meta={meta(session)} project={projectName(session)} thread={thread} />;
  const list = (items: AgentSessionView[], meta: (session: AgentSessionView) => string | undefined, children?: ReactNode) =>
    <ul role="list" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{items.map(row(meta))}{children}</ul>;
  const samples = desktop ? null : sessionThreads.map((id) => <li key={id}>
    <Link to={paths.home} search={{ session: id }} activeOptions={{ exact: true }} data-row="" aria-current={id === sessionId ? 'page' : undefined}
      className="section-link section-item w-full"><span className="w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{sampleSessions[id].title}</span></Link>
  </li>);

  return <>
    <div className="sidebar-fixed">
      <SidebarAction data-row="" icon={<ComposeIcon size={16} />} aria-label="New thread" aria-keyshortcuts={newHint.aria} onClick={() => newThread()}>
        <span className="flex items-center justify-between gap-2">New thread<Keys id="thread.new" /></span>
      </SidebarAction>
      <SearchLauncher />
    </div>
    <div ref={threadList} className="context-sidebar-content relative">
      <nav aria-label="App sections" className="grid gap-0.5">
        <Link to={paths.extensions} data-row="" className="section-link" activeProps={{ 'aria-current': 'page' }}>
          <BlocksIcon size={16} className="shrink-0" />Extensions
        </Link>
        <Link to={paths.tools} data-row="" className="section-link" activeProps={{ 'aria-current': 'page' }}>
          <WrenchIcon size={16} className="shrink-0" />Tools
        </Link>
      </nav>
      {sort === 'recent' ? <Group label="Recent" action={options}>{list(recent, age, samples)}</Group> : <>
        {needs.length > 0 && <Group label="Needs you" count={needs.length}>{list(needs, projectName)}</Group>}
        {pinned.length > 0 && <Group label="Pinned" count={pinned.length}>{list(pinned, projectName)}</Group>}
        {desktop && <Group label="Projects" action={<span className="flex">
          {options}
          <NewProjectDialog onCreated={(project) => { void navigate({ to: paths.home, search: { project: project.id } }); }} />
        </span>}>
          {projectsError && <p className="px-2 py-1 text-xs text-subtle">Not available</p>}
          <Accordion multiple value={openProjects} className="border-t-0" onValueChange={(value) => {
            setProjectExpansion(Object.fromEntries(projects.filter(({ id }) => value.includes(id) !== openProjects.includes(id))
              .map(({ id }) => [id, value.includes(id)])));
          }}>
            {projects.map((project) => <ProjectThreadGroup key={project.id} project={project} title={projectTitle(project)}
              threads={live.filter((item) => item.projectId === project.id)} rest={rest.filter((item) => item.projectId === project.id)}
              open={isOpen(project.id)} active={activeProjectId === project.id} overview={projectId === project.id && !sessionId}
              row={row(age)} onNewThread={() => newThread(project.id)} />)}
          </Accordion>
        </Group>}
        <nav aria-label="Standalone threads">
          <SidebarGroupHeading action={desktop ? undefined : options}>Threads</SidebarGroupHeading>
          {list(standalone, age, samples)}
          {desktop && standalone.length === 0 && <p className="px-2 py-1 text-xs text-subtle">No threads yet</p>}
        </nav>
      </>}
      <ContributionNav />
      {archived.length > 0 && <section aria-label="Archived threads" className="pt-3">
        <button type="button" data-row="" className="section-link section-item w-full" aria-expanded={archiveOpen} onClick={() => setArchiveOpen(!archiveOpen)}>
          <span className="grid w-4 shrink-0 place-items-center">{archiveOpen ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}</span>
          <span className="min-w-0 flex-1 text-left">Archived</span><span aria-hidden="true" className="thread-meta">{archived.length}</span>
        </button>
        {archiveOpen && list(archived, () => undefined)}
      </section>}
    </div>
  </>;
}

/** The Home sidebar for pages that hold no session of their own. */
export function HomeSidebar() {
  const agents = useAgentSnapshot();
  const projects = useProjects();
  return <SessionNavigation sessions={agents.data?.sessions ?? []} projects={projects.data ?? []} projectsError={projects.error} />;
}
