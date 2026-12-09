import { Link, useNavigate } from '@tanstack/react-router';
import { Button, FolderIcon, PlusIcon } from '@yokai/ui';
import type { AgentSession, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { ContributionNav } from '../../extension-views';
import { NewProjectDialog, projectFolderLabel } from '../../projects';
import { sampleSessions, sessionThreads } from '../session-preview';
import type { HomeSessionId } from '../session-preview';

type SessionLink = { id: HomeSessionId; title: string };

function SessionLinks({ items, active }: { items: SessionLink[]; active?: HomeSessionId }) {
  if (items.length === 0) return null;
  return <ul role="list">
    {items.map(({ id, title }) => <li key={id}>
      <Link to={paths.home} search={{ session: id }} activeOptions={{ exact: true }}
        aria-current={id === active ? 'page' : undefined} className="section-link text-xs">
        <span className="min-w-0 wrap-anywhere">{title}</span>
      </Link>
    </li>)}
  </ul>;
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

  return <>
    <div className="mb-2">
      <Button variant="secondary" className="w-full justify-start text-left"
        onClick={() => { void navigate({
          to: paths.home, search: (current) => current.session === 'new' ? current
            : { session: 'new', project: activeProjectId, agent: selectedSession?.provider },
        }); }}><PlusIcon size={15} aria-hidden="true" />New thread</Button>
    </div>
    {desktop && <section aria-label="Projects" className="mb-2">
      <div className="flex items-center justify-between">
        <h2 className="section-heading mb-0">Projects</h2>
        <NewProjectDialog onCreated={(project) => { void navigate({ to: paths.home, search: { project: project.id } }); }} />
      </div>
      {projectsError && <p role="alert" className="px-2 py-1 text-xs">{projectsError.message}</p>}
      {projects.map((project) => {
        const duplicateName = projects.some((item) => item.id !== project.id && item.name === project.name);
        const firstFolder = project.folders[0];
        const title = duplicateName && firstFolder ? project.name + ' · ' + projectFolderLabel(firstFolder) : project.name;
        return <div key={project.id} role="group" aria-label={title} className="session-thread mt-0.5">
          <h3 className="relative pb-0.5">
            <Link to={paths.home} search={{ project: project.id }} activeOptions={{ exact: true }}
              aria-current={projectId === project.id ? 'page' : undefined}
              data-active-project={activeProjectId === project.id}
              className="section-link text-xs data-[active-project=true]:font-semibold">
              <FolderIcon size={15} className="shrink-0" />
              <span className="min-w-0 wrap-anywhere">{title}</span>
            </Link>
          </h3>
          <SessionLinks items={sessions.filter((item) => item.projectId === project.id)} active={sessionId} />
        </div>;
      })}
    </section>}
    <nav aria-label="Standalone threads" className="session-thread mt-2">
      <h2 className="section-heading">Standalone threads</h2>
      <SessionLinks active={sessionId} items={[
        ...standalone,
        ...sessionThreads.map((id) => ({ id, title: sampleSessions[id].title })),
      ]} />
    </nav>
    <ContributionNav />
  </>;
}
