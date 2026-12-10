import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger,
  ComposeIcon, FolderIcon, HoverCard, HoverCardContent, HoverCardTrigger, Tooltip,
} from '@yokai/ui';
import type { AgentSession, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { SearchLauncher } from '../../command-palette';
import { ContributionNav } from '../../extension-views';
import { NewProjectDialog, projectFolderLabel } from '../../projects';
import { useSessionPreview } from '../preview-state';
import { sampleSessions, sessionThreads } from '../session-preview';
import type { HomeSessionId } from '../session-preview';

type SessionLink = { id: HomeSessionId; title: string };

function SessionThreadLink({ id, title, current }: SessionLink & { current: boolean }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);

  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label) return;
    const measure = () => setTruncated(label.scrollWidth > label.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(label);
    return () => observer.disconnect();
  }, [title]);

  return <Tooltip text={title} side="right" disabled={!truncated} className="bg-panel text-left backdrop-filter-none">
    <Link to={paths.home} search={{ session: id }} activeOptions={{ exact: true }}
      aria-current={current ? 'page' : undefined} className="section-link text-xs font-medium">
      <span ref={labelRef} className="min-w-0 flex-1 truncate text-left text-ink">{title}</span>
    </Link>
  </Tooltip>;
}

function SessionLinks({ items, active, nested }: { items: SessionLink[]; active?: HomeSessionId; nested?: boolean }) {
  if (items.length === 0) return null;
  return <ul role="list" className={nested ? 'thread-links' : undefined}>
    {items.map(({ id, title }) => <li key={id}>
      <SessionThreadLink id={id} title={title} current={id === active} />
    </li>)}
  </ul>;
}

function ProjectDetails({ project, title, threadCount, current, onOpenOverview }: {
  project: Project; title: string; threadCount: number; current: boolean; onOpenOverview(): void;
}) {
  return <section aria-label={`${title} details`} className="text-xs">
    <div className="flex items-start justify-between gap-2 px-2.5 py-2">
      <h4 className="min-w-0 wrap-anywhere text-[13px] font-semibold leading-5">{project.name}</h4>
      <span className="shrink-0 rounded-control bg-raised px-1.5 py-0.5 text-muted tabular-nums">
        {threadCount} {threadCount === 1 ? 'thread' : 'threads'}
      </span>
    </div>
    <div className="rule-t px-2.5 py-1.5">
      <h5 className="mb-1 font-medium text-muted">Source folders · {project.folders.length}</h5>
      <ul className="grid gap-0.5" role="list">
        {project.folders.map((folder) => <li key={folder.id} className="flex items-start gap-1.5 py-0.5">
          <FolderIcon size={13} className="mt-0.5 shrink-0 text-muted" />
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
        className="section-link px-1.5 text-xs" onClick={onOpenOverview}>
        Open project overview
      </Link>
    </div>
  </section>;
}

function ProjectThreadGroup({ project, title, threads, sessionId, active, overview }: {
  project: Project; title: string; threads: AgentSession[]; sessionId?: HomeSessionId; active: boolean; overview: boolean;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  return <AccordionItem value={project.id} role="group" aria-label={title} className="session-thread mt-0.5 border-b-0">
    <div className="project-thread-heading relative min-w-0 pb-0.5">
      <HoverCard open={detailsOpen} onOpenChange={setDetailsOpen} delay={220} closeDelay={160}>
        <AccordionHeader>
          <HoverCardTrigger render={
            <AccordionTrigger type="button" data-active-project={active}
              className="section-link w-full text-left text-xs font-medium data-[active-project=true]:font-semibold data-[active-project=true]:text-ink">
              <FolderIcon size={15} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate text-ink">{title}</span>
            </AccordionTrigger>
          } />
        </AccordionHeader>
        <HoverCardContent>
          <ProjectDetails project={project} title={title} threadCount={threads.length}
            current={overview} onOpenOverview={() => setDetailsOpen(false)} />
        </HoverCardContent>
      </HoverCard>
    </div>
    <AccordionPanel className="pb-0">
      {threads.length ? <SessionLinks items={threads} active={sessionId} nested />
        : <p className="py-1 ps-9.5 text-xs text-muted">No threads yet.</p>}
    </AccordionPanel>
  </AccordionItem>;
}

export function SessionNavigation({ sessionId, sessions, projects, projectId, projectsError }: {
  sessionId?: HomeSessionId;
  projectId?: string;
  sessions: AgentSession[];
  projects: Project[];
  projectsError?: Error | null;
}) {
  const navigate = useNavigate();
  const desktop = workbenchClient.mode === 'desktop';
  const knownProjects = new Set(projects.map(({ id }) => id));
  const standalone = sessions.filter(({ projectId }) => !projectId || !knownProjects.has(projectId));
  const selectedSession = sessions.find(({ id }) => id === sessionId);
  const sessionProjectId = selectedSession?.projectId;
  const activeProjectId = projectId ?? (sessionProjectId && knownProjects.has(sessionProjectId) ? sessionProjectId : undefined);
  const projectExpansion = useSessionPreview((state) => state.projectExpansion);
  const setProjectExpansion = useSessionPreview((state) => state.setProjectExpansion);
  const openProjects = projects.filter(({ id }) => projectExpansion[id] ?? id === activeProjectId).map(({ id }) => id);

  return <>
    <button type="button" className="section-link mb-1 w-full text-left text-xs font-medium text-ink"
      onClick={() => { void navigate({
        to: paths.home, search: (current) => current.session === 'new' ? current
          : { session: 'new', project: activeProjectId, agent: selectedSession?.provider },
      }); }}><ComposeIcon size={15} className="shrink-0" />New thread</button>
    <SearchLauncher />
    {desktop && <section aria-label="Projects" className="mb-3">
      <div className="group/project-heading flex items-center justify-between">
        <h2 className="section-heading mb-0 font-normal">Projects</h2>
        <NewProjectDialog onCreated={(project) => { void navigate({ to: paths.home, search: { project: project.id } }); }} />
      </div>
      {projectsError && <p role="alert" className="px-2.5 py-1 text-xs">{projectsError.message}</p>}
      <Accordion multiple value={openProjects} className="border-t-0" onValueChange={(next) => {
        setProjectExpansion(Object.fromEntries(projects.filter(({ id }) => next.includes(id) !== openProjects.includes(id))
          .map(({ id }) => [id, next.includes(id)])));
      }}>
        {projects.map((project) => {
          const duplicateName = projects.some((item) => item.id !== project.id && item.name === project.name);
          const firstFolder = project.folders[0];
          const title = duplicateName && firstFolder ? project.name + ' · ' + projectFolderLabel(firstFolder) : project.name;
          const threads = sessions.filter((item) => item.projectId === project.id);
          return <ProjectThreadGroup key={project.id} project={project} threads={threads} title={title}
            sessionId={sessionId} active={activeProjectId === project.id} overview={projectId === project.id && !sessionId} />;
        })}
      </Accordion>
    </section>}
    <nav aria-label="Standalone threads">
      <h2 className="section-heading font-normal">Standalone threads</h2>
      <SessionLinks active={sessionId} items={[
        ...standalone,
        ...sessionThreads.map((id) => ({ id, title: sampleSessions[id].title })),
      ]} />
    </nav>
    <ContributionNav />
  </>;
}
