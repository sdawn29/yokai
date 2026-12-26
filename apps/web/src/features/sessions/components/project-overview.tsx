import { Link, useNavigate } from '@tanstack/react-router';
import { Button, BranchIcon, ChevronRightIcon, PageGroup, PageHeading, Notice, MessageIcon } from '@yokai/ui';
import type { AgentSessionView, GitRepository, Project, ProjectFolder } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useRepositories } from './git/use-git';
import { ProjectFolders, useRemoveProject } from '../../projects';

export function ProjectOverview({ project, threads }: { project: Project; threads: AgentSessionView[] }) {
  const navigate = useNavigate();
  const remove = useRemoveProject();
  const repositories = useRepositories({ kind: 'project', projectId: project.id }).data;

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
      <span>{count(project.folders.length, 'folder')}</span>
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
    <ProjectFolders key={project.id} project={project} facts={(folder) => <GitFacts folder={folder} repositories={repositories} />} />
  </div>;
}

const parts = (folder: string) => folder.split(/[/\\]/).filter(Boolean);

/** The branch and uncommitted files of the repository a project folder is in. */
function GitFacts({ folder, repositories }: { folder: ProjectFolder; repositories?: readonly GitRepository[] }) {
  const found = repositories?.find((entry) => entry.folders.some((path) => {
    const [parent = '', name] = parts(path).slice(-2);
    return name === folder.name && parent === folder.parent;
  }));
  if (!found) return null;
  if (!found.repository) return <span className="shrink-0 text-xs text-subtle">No Git</span>;
  const branch = found.branch ?? found.head ?? 'No branch';
  return <span className="flex min-w-0 items-center gap-3 text-xs text-subtle">
    {found.changes > 0 && <span className="shrink-0 tabular-nums text-muted">{found.changes} changed</span>}
    <span className="flex min-w-0 items-center gap-1"><BranchIcon size={12} className="shrink-0" aria-hidden="true" />
      <span title={branch} className="min-w-0 max-w-48 truncate font-mono">{branch}</span></span>
  </span>;
}
