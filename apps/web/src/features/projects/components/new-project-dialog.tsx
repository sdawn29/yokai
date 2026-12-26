import { useId, useRef, useState } from 'react';
import { Button, FolderAddIcon, FolderIcon, Modal, TextField, XIcon, IconButton, Notice } from '@yokai/ui';
import { projectFolderLimit, projectNameLimit } from '@yokai/workbench-contract';
import type { Project, ProjectFolder } from '@yokai/workbench-contract';
import { useAddProject, usePickProjectFolders } from '../data/project-queries';
import { projectFolderLabel } from '../project-folder-label';
import { useHint, useShortcut } from '../../shortcuts';

export function NewProjectDialog({ onCreated, control }: {
  onCreated(project: Project): void;
  /** Opened from elsewhere, with no button or shortcut of its own. */
  control?: { open: boolean; onClose(): void };
}) {
  const [opened, setOpen] = useState(false);
  const open = control?.open ?? opened;
  const [name, setName] = useState('');
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const folderHelpId = useId();
  const addFoldersButton = useRef<HTMLButtonElement>(null);
  const pick = usePickProjectFolders();
  const add = useAddProject();
  const pending = pick.isPending || add.isPending;
  const ready = Boolean(name.trim()) && folders.length > 0 && !pending;
  const error = add.error ?? pick.error;

  useShortcut('project.new', control ? undefined : () => setOpen(true));
  const hint = useHint('project.new');

  function close() {
    setOpen(false);
    control?.onClose();
    setName('');
    setFolders([]);
    pick.reset();
    add.reset();
  }

  return <>
    {!control && <IconButton label="Add project" shortcut={hint.text} side="right" aria-haspopup="dialog" aria-keyshortcuts={hint.aria} onClick={() => setOpen(true)}>
      <FolderAddIcon size={16} />
    </IconButton>}
    <Modal title="New project" open={open} initialFocus={'#' + inputId} dismissible={!pending}
      onOpenChange={(next) => { if (!next) close(); }}>
      <form className="mt-4 grid gap-4 [&_label]:font-medium [&_label]:text-muted" onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        add.mutate({ name: name.trim(), folderIds: folders.map(({ id }) => id) }, {
          onSuccess: (project) => {
            close();
            onCreated(project);
          },
        });
      }}>
        <TextField id={inputId} label="Project name" value={name} className="bg-inset/45 placeholder:text-subtle"
          placeholder="e.g. Website redesign" required
          maxLength={projectNameLimit} autoComplete="off" disabled={add.isPending} onValueChange={setName} />
        <fieldset aria-describedby={folderHelpId} className="min-w-0">
          <legend className="text-xs font-medium text-muted">Source folders</legend>
          <p id={folderHelpId} className="mt-1 text-xs text-subtle">Add at least one folder. The first is the working directory.</p>
          <div className="ui-inset ui-squircle mt-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <Button ref={addFoldersButton} type="button" variant="secondary"
                disabled={pending || folders.length >= projectFolderLimit}
                onClick={() => {
                  add.reset();
                  pick.mutate({ retainedIds: folders.map(({ id }) => id) }, {
                    onSuccess: (selected) => { if (selected) setFolders(selected); },
                  });
                }}><FolderAddIcon size={16} />Add folders</Button>
              <p role="status" className="text-xs text-subtle tabular-nums">{folders.length} of {projectFolderLimit} selected</p>
            </div>
            {folders.length > 0 && <ul aria-label="Selected source folders" className="rule-t ui-dividers max-h-44 overflow-y-auto overscroll-contain px-3">
              {folders.map((folder, index) => <li key={folder.id} className="flex min-w-0 items-center gap-2 py-2">
                <span className="grid size-control shrink-0 place-items-center rounded-control bg-raised text-muted"><FolderIcon size={16} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="min-w-0 wrap-anywhere text-ui font-medium">{folder.name}</span>
                    {index === 0 && <span className="rounded-sm bg-raised px-2 text-caption text-muted">Working directory</span>}
                  </div>
                  {folder.parent && <p className="wrap-anywhere text-xs text-subtle">{folder.parent}</p>}
                </div>
                <IconButton label={'Remove ' + projectFolderLabel(folder)} disabled={pending}
                  onClick={() => {
                    setFolders((current) => current.filter(({ id }) => id !== folder.id));
                    requestAnimationFrame(() => addFoldersButton.current?.focus());
                  }}>
                  <XIcon size={16} />
                </IconButton>
              </li>)}
            </ul>}
          </div>
        </fieldset>
        {error && <Notice>{error.message}</Notice>}
        <div className="rule-t flex flex-wrap justify-end gap-2 pt-3">
          <Button type="button" variant="secondary" disabled={pending} onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            {add.isPending ? 'Creating project' : 'Create project'}
          </Button>
        </div>
      </form>
    </Modal>
  </>;
}
