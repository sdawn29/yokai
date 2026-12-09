import { useNavigate } from '@tanstack/react-router';
import { Button, FolderIcon } from '@yokai/ui';
import type { Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { projectFolderLabel, useRemoveProject } from '../../projects';

export function ProjectOverview({ project }: { project: Project }) {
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
    <section aria-label="Project threads" className="ui-surface p-5 md:p-6">
      <FolderIcon size={22} className="mb-3 text-muted" />
      <h2 className="text-lg font-semibold">Project threads</h2>
      <h3 className="mt-4 text-sm font-medium">Source folders</h3>
      <ul className="mt-2 grid gap-1 text-sm text-muted">
        {project.folders.map((folder) => <li key={folder.id} className="break-words">{projectFolderLabel(folder)}</li>)}
      </ul>
      <p className="mt-4 text-sm text-muted">Choose <strong className="font-medium text-ink">New thread</strong> in the sidebar to start here.</p>
      {remove.error && <p className="mt-3 text-sm" role="alert">{remove.error.message}</p>}
    </section>
    <Button className="mt-4 text-muted" disabled={remove.isPending} onClick={() => { void forgetProject(); }}>Remove project</Button>
  </div>;
}
