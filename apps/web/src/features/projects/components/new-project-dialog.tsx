import { useId, useState } from 'react';
import { Button, FolderIcon, Modal, PlusIcon, XIcon } from '@yokai/ui';
import { projectFolderLimit, projectNameLimit } from '@yokai/workbench-contract';
import type { Project, ProjectFolder } from '@yokai/workbench-contract';
import { useAddProject, usePickProjectFolders } from '../data/project-queries';
import { projectFolderLabel } from '../project-folder-label';

export function NewProjectDialog({ onCreated }: { onCreated(project: Project): void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const pick = usePickProjectFolders();
  const add = useAddProject();
  const pending = pick.isPending || add.isPending;
  const ready = Boolean(name.trim()) && folders.length > 0 && !pending;
  const error = add.error ?? pick.error;

  function close() {
    setOpen(false);
    setName('');
    setFolders([]);
    pick.reset();
    add.reset();
  }

  return <>
    <Button type="button" className="size-8 shrink-0 px-0! text-muted"
      aria-label="Add project" title="Add project" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <PlusIcon size={15} aria-hidden="true" />
    </Button>
    <Modal title="New project" open={open} initialFocus={'#' + inputId} dismissible={!pending}
      onOpenChange={(next) => { if (!next) close(); }}>
      <form className="mt-4 grid gap-5" onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        add.mutate({ name: name.trim(), folderIds: folders.map(({ id }) => id) }, {
          onSuccess: (project) => {
            close();
            onCreated(project);
          },
        });
      }}>
        <div className="grid gap-1.5">
          <label htmlFor={inputId} className="text-sm font-medium">Project name</label>
          <input id={inputId} className="ui-input w-full px-3 py-2" value={name} required
            maxLength={projectNameLimit} autoComplete="off" disabled={add.isPending}
            onChange={(event) => setName(event.target.value)} />
        </div>
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">Source folders</legend>
          {folders.length > 0 && <ul aria-label="Selected source folders" className="ui-inset mt-2 max-h-44 overflow-auto p-1">
            {folders.map((folder) => <li key={folder.id} className="flex min-w-0 items-center gap-2 pl-2">
              <FolderIcon size={15} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 py-1 text-sm break-words">{projectFolderLabel(folder)}</span>
              <Button type="button" className="size-8 shrink-0 px-0! text-muted" disabled={pending}
                aria-label={'Remove ' + projectFolderLabel(folder)} title="Remove folder"
                onClick={() => setFolders((current) => current.filter(({ id }) => id !== folder.id))}>
                <XIcon size={14} aria-hidden="true" />
              </Button>
            </li>)}
          </ul>}
          <Button type="button" variant="secondary" className="mt-2" disabled={pending || folders.length >= projectFolderLimit}
            onClick={() => {
              add.reset();
              pick.mutate({ retainedIds: folders.map(({ id }) => id) }, {
                onSuccess: (selected) => { if (selected) setFolders(selected); },
              });
            }}><PlusIcon size={15} aria-hidden="true" />Add folders</Button>
        </fieldset>
        {error && <p role="alert" className="text-sm">{error.message}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" disabled={pending} onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!ready}>Create project</Button>
        </div>
      </form>
    </Modal>
  </>;
}
