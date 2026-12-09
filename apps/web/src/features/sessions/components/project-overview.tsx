import { Link, useNavigate } from '@tanstack/react-router';
import { Button, ChevronRightIcon, EmptyState, FolderIcon, PageHeading } from '@yokai/ui';
import type { AgentSession, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { projectFolderLabel, useRemoveProject } from '../../projects';

export function ProjectOverview({ project, threads }: { project: Project; threads: AgentSession[] }) {
  const navigate = useNavigate();
  const remove = useRemoveProject();

  async function forgetProject() {
    try {
      await remove.mutateAsync(project.id);
      await navigate({ to: paths.home, search: {}, replace: true });
    } catch {
      // The mutation renders the error beside the project controls.
    }
  }

  return <div className="page-content">
    <PageHeading title="Project overview" icon={<FolderIcon size={17} />} actions={
      <Button variant="secondary" disabled={remove.isPending} onClick={() => { void forgetProject(); }}>Remove project</Button>
    } />
    {remove.error && <p className="mt-2 text-sm" role="alert">{remove.error.message}</p>}
    <section className="mt-4" aria-labelledby="project-threads">
      <h3 id="project-threads" className="mb-1.5 text-xs font-semibold text-muted">Project threads</h3>
      {threads.length ? <ul role="list" className="ui-list">
        {threads.map(({ id, title }) => <li key={id}>
          <Link to={paths.home} search={{ session: id }} className="ui-list-link justify-between text-[13px]">
            <span className="min-w-0 wrap-break-word">{title}</span>
            <ChevronRightIcon size={14} className="shrink-0 text-muted" aria-hidden="true" />
          </Link>
        </li>)}
      </ul> : <EmptyState heading="h3" title="No project threads yet" description="Choose New thread in the sidebar to start here." />}
    </section>
    <section className="mt-4" aria-labelledby="project-folders">
      <h3 id="project-folders" className="mb-1.5 text-xs font-semibold text-muted">Source folders</h3>
      <ul role="list" className="ui-list text-[13px] text-muted">
        {project.folders.map((folder) => <li key={folder.id} className="ui-row">
          <FolderIcon size={14} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 wrap-break-word">{projectFolderLabel(folder)}</span>
        </li>)}
      </ul>
    </section>
  </div>;
}
