import { useId, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, ChevronDownIcon, FolderIcon, PlusIcon } from '@yokai/ui';
import type { AgentProvider, AgentSession, Project } from '@yokai/workbench-contract';
import { paths, workspace } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { ContributionNav } from '../../extension-views';
import { NewProjectDialog, projectFolderLabel } from '../../projects';
import { useCreateAgentSession } from '../data/agent-mutations';
import { sampleSessions, sessionThreads } from '../session-preview';
import type { HomeSessionId } from '../session-preview';

type SessionLink = { id: HomeSessionId; title: string };

function SessionLinks({ items, active }: { items: SessionLink[]; active?: HomeSessionId }) {
  if (items.length === 0) return null;
  return <ul role="list">
    {items.map(({ id, title }) => <li key={id}>
      <Link to={paths.home} search={{ session: id }} activeOptions={{ exact: true }}
        aria-current={id === active ? 'page' : undefined} title={title} className="section-link block text-xs">
        <span className="line-clamp-2 break-words py-1">{title}</span>
      </Link>
    </li>)}
  </ul>;
}

export function SessionNavigation({ sessionId, sessions, projects, projectId, cursorAvailable, loading, projectsError }: {
  sessionId?: HomeSessionId;
  projectId?: string;
  sessions: AgentSession[];
  projects: Project[];
  cursorAvailable: boolean;
  loading: boolean;
  projectsError?: Error | null;
}) {
  const navigate = useNavigate();
  const create = useCreateAgentSession();
  const providerChoicesId = useId();
  const [choosingProvider, setChoosingProvider] = useState(false);
  const desktop = workbenchClient.mode === 'desktop';
  const knownProjects = new Set(projects.map(({ id }) => id));
  const otherSessions = sessions.filter(({ projectId }) => !projectId || !knownProjects.has(projectId));
  const sessionProjectId = sessions.find(({ id }) => id === sessionId)?.projectId;
  const activeProjectId = projectId ?? (sessionProjectId && knownProjects.has(sessionProjectId) ? sessionProjectId : undefined);
  const activeProject = projects.find(({ id }) => id === activeProjectId);
  const creationDisabled = loading || create.isPending || (Boolean(projectId) && !activeProject);

  function start(provider: AgentProvider, folderId?: string) {
    create.mutate(activeProjectId ? { provider, projectId: activeProjectId, ...(folderId ? { folderId } : {}) } : { provider }, {
      onSuccess: (id) => {
        if (!id) return;
        setChoosingProvider(false);
        void navigate({ to: paths.home, search: { session: id } });
      },
    });
  }

  return <>
    <div className="mb-4">
      {desktop ? <>
        <Button variant="secondary" className="w-full justify-start text-left"
          disabled={creationDisabled}
          title={activeProject ? 'New thread in ' + activeProject.name : undefined}
          aria-expanded={cursorAvailable ? choosingProvider : undefined}
          aria-controls={cursorAvailable ? providerChoicesId : undefined}
          onClick={() => cursorAvailable ? setChoosingProvider((open) => !open) : start('mock')}>
          <PlusIcon size={15} aria-hidden="true" />New thread
          {cursorAvailable && <ChevronDownIcon size={13} aria-hidden="true"
            className={choosingProvider ? 'ml-auto rotate-180 text-muted' : 'ml-auto text-muted'} />}
        </Button>
        {cursorAvailable && <div id={providerChoicesId} hidden={!choosingProvider} className="ui-surface mt-1 p-1">
          <p className="px-2 py-1 text-xs break-words text-muted">
            {activeProject ? 'Choose an agent for ' + activeProject.name : 'Choose an agent'}
          </p>
          <Button className="w-full justify-start" disabled={creationDisabled}
            onClick={() => start('mock')}>Mock agent</Button>
          <form key={activeProjectId} onSubmit={(event) => {
            event.preventDefault();
            const selection = new FormData(event.currentTarget).get('sourceFolder');
            const folder = activeProject?.folders.find(({ id }) => id === selection) ?? activeProject?.folders[0];
            start('cursor', folder?.id);
          }}>
            {activeProject && activeProject.folders.length > 1 && <label className="mx-2 my-1 grid gap-1 text-xs text-muted">
              Cursor working folder
              <select name="sourceFolder" className="ui-inset w-full min-w-0 px-2 py-1.5 text-xs text-ink"
                disabled={creationDisabled}>
                {activeProject.folders.map((folder) => <option key={folder.id} value={folder.id}>{projectFolderLabel(folder)}</option>)}
              </select>
            </label>}
            <Button type="submit" className="w-full justify-start" disabled={creationDisabled}>Cursor</Button>
          </form>
        </div>}
        {create.error && <p className="px-2 py-1 text-xs" role="alert">{create.error.message}</p>}
      </> : <Link to={paths.home} search={{ session: 'new' }} aria-current={sessionId === 'new' ? 'page' : undefined}
        className="section-link"><PlusIcon size={15} aria-hidden="true" />New thread</Link>}
    </div>
    {desktop && <section aria-label="Projects" className="mb-4">
      <div className="flex items-center justify-between">
        <h2 className="section-heading mb-0">Projects</h2>
        <NewProjectDialog onCreated={(project) => { void navigate({ to: paths.home, search: { project: project.id } }); }} />
      </div>
      {projectsError && <p role="alert" className="px-2 py-1 text-xs">{projectsError.message}</p>}
      {projects.map((project) => {
        const duplicateName = projects.some((item) => item.id !== project.id && item.name === project.name);
        const firstFolder = project.folders[0];
        const title = duplicateName && firstFolder ? project.name + ' · ' + projectFolderLabel(firstFolder) : project.name;
        return <div key={project.id} role="group" aria-label={title} className="session-thread mt-1">
          <h3 className="relative pb-0.5">
            <Link to={paths.home} search={{ project: project.id }} activeOptions={{ exact: true }}
              aria-current={projectId === project.id ? 'page' : undefined}
              data-active-project={activeProjectId === project.id} title={title}
              className="section-link text-xs data-[active-project=true]:font-semibold">
              <FolderIcon size={15} className="shrink-0" />
              <span className="line-clamp-2 break-words">{title}</span>
            </Link>
          </h3>
          <SessionLinks items={sessions.filter((item) => item.projectId === project.id)} active={sessionId} />
        </div>;
      })}
    </section>}
    <h2 className="section-heading">Sessions</h2>
    {otherSessions.length > 0 && <nav aria-label="Other sessions" className="session-thread mt-2">
      <h3 className="relative px-2 pt-1 pb-2 text-xs font-semibold text-muted">Other sessions</h3>
      <SessionLinks active={sessionId} items={otherSessions} />
    </nav>}
    <nav aria-label={workspace.name} className="session-thread mt-2">
      <h3 className="relative flex min-w-0 items-center gap-2 px-2 pt-1 pb-2 text-xs font-semibold text-muted">
        <FolderIcon size={15} className="shrink-0" />{workspace.name}
      </h3>
      <SessionLinks active={sessionId} items={[
        ...sessionThreads.map((id) => ({ id, title: sampleSessions[id].title })),
      ]} />
    </nav>
    <ContributionNav />
  </>;
}
