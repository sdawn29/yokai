import type { ReactNode } from 'react';
import { ActionMenu, EllipsisIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, IconButton, Notice, PageGroup, XIcon } from '@yokai/ui';
import { projectFolderLimit } from '@yokai/workbench-contract';
import type { Project, ProjectFolder } from '@yokai/workbench-contract';
import { usePickProjectFolders, useUpdateProject } from '../data/project-queries';
import { projectFolderLabel } from '../project-folder-label';

/** A project's folders, edited in place. The first is where new threads start. */
export function ProjectFolders({ project, facts }: { project: Project; facts?(folder: ProjectFolder): ReactNode }) {
  const pick = usePickProjectFolders();
  const update = useUpdateProject();
  const pending = pick.isPending || update.isPending;
  const error = update.error ?? pick.error;
  const ids = project.folders.map(({ id }) => id);
  const save = (folderIds: string[]) => update.mutate({ id: project.id, folderIds });
  function add() {
    update.reset();
    pick.mutate({ retainedIds: [] }, { onSuccess: (picked) => { if (picked?.length) save([...ids, ...picked.map(({ id }) => id)]); } });
  }

  return <PageGroup label="Folders" id="project-folders" action={<IconButton label="Add folders" disabled={pending || ids.length >= projectFolderLimit} onClick={add}><FolderAddIcon size={16} /></IconButton>}>
    <ul role="list" aria-label="Folders" className="ui-list">
      {project.folders.map((folder, index) => <li key={folder.id} className="ui-row gap-3 py-1">
        {index === 0 ? <FolderOpenIcon size={16} className="mt-0.5 shrink-0 self-start text-muted" aria-hidden="true" /> : <FolderIcon size={16} className="mt-0.5 shrink-0 self-start text-muted" aria-hidden="true" />}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4"><span className="grid min-w-0 flex-1 basis-40">
          <span className="flex min-w-0 items-center gap-2"><span className="min-w-0 text-ui font-medium wrap-break-word">{folder.name}</span>
            {index === 0 && <span className="shrink-0 text-xs text-subtle">Primary</span>}</span>
          {folder.parent && <span className="text-xs text-subtle wrap-break-word">in {folder.parent}</span>}
        </span>{facts?.(folder)}</span>
        <ActionMenu label={`Actions for ${projectFolderLabel(folder)}`} hint="Folder actions" trigger={<EllipsisIcon size={16} />}
          items={[
            { value: 'primary', label: 'Make primary', icon: <FolderOpenIcon size={16} />, disabled: pending || index === 0 },
            { value: 'remove', label: 'Remove from project', icon: <XIcon size={16} />, detail: 'The folder is not touched', separated: true, disabled: pending || ids.length === 1 },
          ]}
          onAction={(value) => {
            const rest = ids.filter((id) => id !== folder.id);
            save(value === 'primary' ? [folder.id, ...rest] : rest);
          }} />
      </li>)}
    </ul>
    {error ? <Notice form="line" className="mt-2">{error.message}</Notice>
      : update.isSuccess && <Notice form="line" tone="info" role="status" className="mt-2">New threads use these folders. Started threads keep the ones they began with.</Notice>}
  </PageGroup>;
}
