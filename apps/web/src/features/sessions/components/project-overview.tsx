import { Link, useNavigate } from '@tanstack/react-router';
import { Button, ChevronRightIcon, FolderIcon, PageGroup, PageHeading, Notice, MessageIcon } from '@yokai/ui';
import type { AgentSessionView, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { projectFolderLabel, useRemoveProject } from '../../projects';

export function ProjectOverview({ project, threads }: { project: Project; threads: AgentSessionView[] }) {
  const navigate = useNavigate();
  const remove = useRemoveProject();

  async function forgetProject() {
    try {
      await remove.mutateAsync(project.id);
      await navigate({ to: paths.home, search: { session: 'new' }, replace: true });
    } catch {
      // The mutation renders the error beside the project controls.
    }
  }

  const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

  return <div className="page-content">
    <PageHeading title={project.name} metadata={<>
      <span>{count(threads.length, 'thread')}</span>
      <span aria-hidden="true">·</span>
      <span>{count(project.folders.length, 'source folder')}</span>
    </>} actions={<>
      <Button disabled={remove.isPending} onClick={() => { void forgetProject(); }}>Remove project</Button>
      <Button variant="primary" onClick={() => { void navigate({ to: paths.home, search: { session: 'new', project: project.id } }); }}>
        Start a thread
      </Button>
    </>} />
    {remove.error && <Notice>{remove.error.message}</Notice>}
    <PageGroup label="Project threads" id="project-threads">
      {threads.length ? <ul role="list" className="ui-list">
        {threads.map(({ id, title }) => <li key={id}>
          <Link to={paths.home} search={{ session: id }} className="ui-list-link gap-3 py-2 text-ui">
            <MessageIcon size={16} className="shrink-0 text-subtle" />
            <span className="min-w-0 flex-1 wrap-break-word">{title}</span>
            <ChevronRightIcon size={12} className="shrink-0 text-subtle" aria-hidden="true" />
          </Link>
        </li>)}
      </ul> : <p className="ui-list px-3 py-3 text-ui text-muted">No threads yet</p>}
    </PageGroup>
    <PageGroup label="Source folders" id="project-folders">
      <ul role="list" className="ui-list text-ui text-muted">
        {project.folders.map((folder) => <li key={folder.id} className="ui-row gap-3 py-2">
          <FolderIcon size={16} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 wrap-break-word">{projectFolderLabel(folder)}</span>
        </li>)}
      </ul>
    </PageGroup>
  </div>;
}
