import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ActionMenu, ArchiveIcon, BaseButton, BellIcon, BellOffIcon, BlocksIcon, Button, ChevronDownIcon, ChevronRightIcon, ComposeIcon, EllipsisIcon,
  FolderIcon, GhostIcon, PinIcon, SearchIcon, Tooltip, Collapsible, CollapsiblePanel, CollapsibleTrigger, Toggle, ToggleGroup,
} from '@yokai/ui';
import type { AgentSessionView, Project } from '@yokai/workbench-contract';
import { useLayout } from '../../../app/layout-state';
import { SettingsLink } from '../../../app/settings-link';
import { paths } from '../../../config/constants';
import { useRemote } from '../../../platform/remote-bridge';
import { ContributionNav } from '../../extension-views';
import { NewProjectDialog, projectFolderLabel, projectTitle } from '../../projects';
import { useShortcut } from '../../shortcuts';
import { threadCommands, useThreadCommands } from '../thread-commands';
import type { ThreadCommand } from '../thread-commands';
import { lastLine, threadActivity, threadDay, threadStates, threadStatus } from '../thread-status';
import type { ThreadState } from '../thread-status';
import { useNow } from '../use-now';
import { AgentLogo } from './agent-logo';
import { Spirit } from './live-status';
import { threadMenuItem } from './thread-menu';

/** The filter chip that hides nothing. */
const everyProject = 'all';

const states: Record<ThreadState, { label: string; color: string; face: Parameters<typeof Spirit>[0] }> = {
  needs: { label: 'Needs you', color: 'text-caution', face: { mood: 'needs' } },
  failed: { label: 'Failed', color: 'text-danger', face: { mood: 'failed' } },
  running: { label: 'Working', color: 'text-info', face: { working: 'other' } },
  unread: { label: 'New reply', color: 'text-positive', face: { mood: 'completed' } },
};
/** Two rows of faces. Any more are in the list, with their state. */
const facesShown = 8;
/** The filter for threads that belong to no project. */
const noProject = 'none';
/** A Mac is reached by its own name where the network allows. */
const macName = location.hostname.endsWith('.local') ? location.hostname.slice(0, -'.local'.length).replaceAll('-', ' ') : 'your Mac';

/** A phone's left room: who needs you now, then every thread by when it was last worked on. */
export function PhoneThreads({ sessionId, sessions, projects, projectsError }: {
  sessionId?: string; sessions: AgentSessionView[]; projects: Project[]; projectsError?: Error | null;
}) {
  const navigate = useNavigate();
  const now = useNow();
  const thread = useThreadCommands();
  const connected = useRemote((state) => state.connected);
  const alerts = useLayout((state) => state.sidebarAlerts);
  const quiet = useLayout((state) => state.doNotDisturb);
  const setOptions = useLayout((state) => state.setSidebarOptions);
  const setSearch = useLayout((state) => state.setCommandOpen);
  const setLeftOpen = useLayout((state) => state.setLeftOpen);
  const [filter, setFilter] = useState<string>();
  const [archiveOpen, setArchiveOpen] = useState(false);

  const project = projects.find(({ id }) => id === filter);
  const known = new Set(projects.map(({ id }) => id));
  const loose = ({ projectId }: AgentSessionView) => !projectId || !known.has(projectId);
  const listed = (session: AgentSessionView) => project ? session.projectId === project.id : filter === noProject ? loose(session) : true;
  const recent = [...sessions].sort((a, b) => (threadActivity(b) ?? 0) - (threadActivity(a) ?? 0));
  const live = recent.filter(({ archived }) => !archived);
  // Whatever the filter, so that a thread waiting in another project is not missed.
  const faces = threadStates.flatMap((state) => live.filter((session) => threadStatus(session)?.state === state)).slice(0, facesShown);
  const rest = live.filter((session) => listed(session) && !faces.includes(session));
  const shown = [...rest.filter(({ pinned }) => pinned), ...rest.filter(({ pinned }) => !pinned)];
  const archived = recent.filter((session) => session.archived && listed(session));

  function newThread() {
    void navigate({ to: paths.home, search: { session: 'new', project: project?.id, agent: sessions.find(({ id }) => id === sessionId)?.provider } });
    // The new thread may be the page already open.
    setLeftOpen(false);
  }
  useShortcut('thread.new', newThread);

  const chip = (id: string | undefined, label: string) => <Toggle key={label + id} value={id ?? everyProject} data-slot="phone-chip" className="phone-chip">{label}</Toggle>;
  const row = (session: AgentSessionView) => <ThreadRow key={session.id} session={session} current={session.id === sessionId} now={now} thread={thread} />;

  return <>
    <div className="phone-threads">
      <header className="flex items-start gap-1 ps-5 pe-2 pt-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-title font-semibold tracking-tight">Threads</h2>
          <Link to={paths.settings} search={{ panel: 'devices' }} className="flex min-h-control min-w-0 items-start gap-2 text-xs text-muted">
            <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-sm ${connected ? 'bg-positive' : 'bg-caution'}`} />
            <span className="min-w-0 truncate">{connected ? `Connected to ${macName}` : 'Can’t reach your Mac'}</span>
          </Link>
        </div>
        <ActionMenu label="Alerts" trigger={quiet || !alerts ? <BellOffIcon size={16} /> : <BellIcon size={16} />}
          onAction={(value) => setOptions(value === 'quiet' ? { doNotDisturb: !quiet } : { sidebarAlerts: !alerts })} items={[
            { value: 'alerts', label: 'Alerts from other threads', icon: <BellIcon size={16} />, checked: alerts },
            { value: 'quiet', label: 'Do not disturb', icon: <BellOffIcon size={16} />, checked: quiet },
          ]} />
        <Tooltip text="Tools"><Link to={paths.settings} search={{ panel: 'tools' }} aria-label="Tools" className="section-nav-link"><BlocksIcon size={16} /></Link></Tooltip>
        <SettingsLink />
      </header>

      {faces.length > 0 && <ul role="list" aria-label="Happening now" className="grid grid-cols-4 gap-1 px-3 pt-2 pb-2">
        {faces.map((session) => {
          const { label, color, face } = states[threadStatus(session)!.state];
          return <li key={session.id} className="min-w-0" data-thread={session.id}>
            <Link to={paths.home} search={{ session: session.id }} activeOptions={{ exact: true }} aria-current={session.id === sessionId ? 'page' : undefined} className="phone-face">
              <Spirit {...face} size={60} />
              <span className="grid w-full text-caption">
                <span className="line-clamp-2 leading-4 wrap-anywhere">{session.title}</span><span className={color}>{label}</span>
              </span>
            </Link>
          </li>;
        })}
      </ul>}

      <div className="phone-chips">
        <ToggleGroup aria-label="Projects" data-slot="phone-chip-group" className="contents" deselectable={false} value={[filter ?? everyProject]}
          onValueChange={([id]) => setFilter(id === everyProject ? undefined : id)}>
          {chip(undefined, 'All')}
          {projects.map((item) => chip(item.id, projectTitle(item, projects)))}
          {projects.length > 0 && live.some(loose) && chip(noProject, 'No project')}
        </ToggleGroup>
        <NewProjectDialog onCreated={({ id }) => setFilter(id)} />
      </div>
      {projectsError && <p className="px-5 pb-2 text-xs text-subtle">Projects are not available</p>}

      {project && <Link to={paths.home} search={{ project: project.id }} activeOptions={{ exact: true }} aria-label={`Open ${project.name} overview`} className="phone-row">
        <FolderIcon size={20} /><span className="min-w-0 flex-1 truncate">{project.folders.map(projectFolderLabel).join(', ')}</span><ChevronRightIcon size={16} />
      </Link>}
      <ul role="list" aria-label="All threads">{shown.map(row)}</ul>
      {shown.length === 0 && <p className="px-5 py-3 text-xs text-muted">{faces.some(listed) ? 'No other threads' : 'No threads yet'}</p>}

      {archived.length > 0 && <Collapsible open={archiveOpen} onOpenChange={setArchiveOpen}>
        <CollapsibleTrigger className="phone-row font-normal after:hidden">
          <ArchiveIcon size={20} /><span className="min-w-0 flex-1">{archived.length} archived</span>{archiveOpen ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}
        </CollapsibleTrigger>
        <CollapsiblePanel><ul role="list" aria-label="Archived threads">{archived.map(row)}</ul></CollapsiblePanel>
      </Collapsible>}
      <div className="px-3"><ContributionNav /></div>
    </div>
    <div className="phone-dock">
      <BaseButton type="button" aria-haspopup="dialog" onClick={() => setSearch(true)} className="glass"><SearchIcon size={20} />Search</BaseButton>
      <Button variant="primary" aria-label="New thread" onClick={newThread}><ComposeIcon size={22} /></Button>
    </div>
  </>;
}


function ThreadRow({ session, current, now, thread }: { session: AgentSessionView; current: boolean; now: number; thread: ReturnType<typeof useThreadCommands> }) {
  const status = threadStatus(session);
  const at = threadActivity(session);
  return <li className="phone-thread" data-thread={session.id}>
    <Link to={paths.home} search={{ session: session.id }} activeOptions={{ exact: true }} aria-current={current ? 'page' : undefined} className="grid min-w-0 flex-1 gap-1 py-3">
      <span className="flex min-w-0 items-center gap-2 text-ui">
        <span className="truncate font-medium">{session.title}</span>
        {session.pinned && <PinIcon size={16} role="img" aria-hidden={false} aria-label="Pinned" className="shrink-0 text-subtle" />}
        <span className={`ms-auto shrink-0 text-caption ${status ? states[status.state].color : 'text-subtle'}`}>{status ? states[status.state].label : at !== undefined && threadDay(at, now)}</span>
      </span>
      <span className="flex min-w-0 items-center gap-2 text-xs text-muted">
        <span className="shrink-0 text-subtle">{session.provider === 'mock' ? <GhostIcon size={14} /> : <AgentLogo provider={session.provider} />}</span>
        <span className="truncate">{lastLine(session)}</span>
      </span>
    </Link>
    <ActionMenu label={`Actions for ${session.title}`} hint="Thread actions" trigger={<EllipsisIcon size={16} />}
      items={threadCommands(session).map((command) => threadMenuItem(session, command, thread))} onAction={(value) => thread.run(session, value as ThreadCommand)} />
  </li>;
}
