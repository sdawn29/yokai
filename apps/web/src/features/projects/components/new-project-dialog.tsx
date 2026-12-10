import { useId, useState } from 'react';
import { Button, FolderAddIcon, FolderIcon, Modal, PlusIcon, TextField, Tooltip, XIcon } from '@yokai/ui';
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
    <Tooltip text="Add project" side="right">
      <button type="button" className="grid size-6 shrink-0 place-items-center rounded-sm border-0 bg-transparent p-0 text-muted opacity-0 group-hover/project-heading:opacity-100 hover:text-ink focus-visible:text-ink focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus motion-safe:transition-colors"
        aria-label="Add project" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <FolderAddIcon size={14} className="size-3.5" />
      </button>
    </Tooltip>
    <Modal title="New project" open={open} initialFocus={'#' + inputId} dismissible={!pending}
      onOpenChange={(next) => { if (!next) close(); }}>
      <form className="mt-2.5 grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        add.mutate({ name: name.trim(), folderIds: folders.map(({ id }) => id) }, {
          onSuccess: (project) => {
            close();
            onCreated(project);
          },
        });
      }}>
        <TextField id={inputId} label="Project name" value={name} required
          maxLength={projectNameLimit} autoComplete="off" disabled={add.isPending} onValueChange={setName} />
        <fieldset className="min-w-0">
          <legend className="text-xs font-semibold">Source folders</legend>
          {folders.length > 0 && <ul aria-label="Selected source folders" className="ui-inset ui-dividers mt-1.5 max-h-44 overflow-auto px-1">
            {folders.map((folder) => <li key={folder.id} className="flex min-w-0 items-center gap-1.5 pl-1.5">
              <FolderIcon size={15} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 py-1 text-[13px] break-words">{projectFolderLabel(folder)}</span>
              <Button type="button" className="size-control shrink-0 px-0! text-muted" disabled={pending}
                aria-label={'Remove ' + projectFolderLabel(folder)}
                onClick={() => setFolders((current) => current.filter(({ id }) => id !== folder.id))}>
                <XIcon size={14} aria-hidden="true" />
              </Button>
            </li>)}
          </ul>}
          <Button type="button" variant="secondary" className="mt-1.5" disabled={pending || folders.length >= projectFolderLimit}
            onClick={() => {
              add.reset();
              pick.mutate({ retainedIds: folders.map(({ id }) => id) }, {
                onSuccess: (selected) => { if (selected) setFolders(selected); },
              });
            }}><PlusIcon size={15} aria-hidden="true" />Add folders</Button>
        </fieldset>
        {error && <p role="alert" className="text-sm">{error.message}</p>}
        <div className="rule-t flex justify-end gap-1.5 pt-2.5">
          <Button type="button" disabled={pending} onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!ready}>Create project</Button>
        </div>
      </form>
    </Modal>
  </>;
}
