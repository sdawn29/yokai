import { useId, useRef, useState } from 'react';
import { Button, FolderAddIcon, FolderIcon, Modal, TextField, Tooltip, XIcon, BaseButton } from '@yokai/ui';
import { projectFolderLimit, projectNameLimit } from '@yokai/workbench-contract';
import type { Project, ProjectFolder } from '@yokai/workbench-contract';
import { useAddProject, usePickProjectFolders } from '../data/project-queries';
import { projectFolderLabel } from '../project-folder-label';
import { useHint, useShortcut } from '../../shortcuts';

export function NewProjectDialog({ onCreated }: { onCreated(project: Project): void }) {
  const [open, setOpen] = useState(false);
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

  useShortcut('project.new', () => setOpen(true));
  const hint = useHint('project.new');

  function close() {
    setOpen(false);
    setName('');
    setFolders([]);
    pick.reset();
    add.reset();
  }

  return <>
    <Tooltip text="Add project" shortcut={hint.text} side="right">
      <BaseButton type="button" className="grid size-control shrink-0 place-items-center rounded-control border-0 bg-transparent p-0 text-muted hover:bg-raised hover:text-ink motion-safe:transition-colors"
        aria-label="Add project" aria-haspopup="dialog" aria-keyshortcuts={hint.aria} onClick={() => setOpen(true)}>
        <FolderAddIcon size={14} className="size-3.5" />
      </BaseButton>
    </Tooltip>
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
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
              <Button ref={addFoldersButton} type="button" variant="secondary"
                disabled={pending || folders.length >= projectFolderLimit}
                onClick={() => {
                  add.reset();
                  pick.mutate({ retainedIds: folders.map(({ id }) => id) }, {
                    onSuccess: (selected) => { if (selected) setFolders(selected); },
                  });
                }}><FolderAddIcon size={15} />Add folders</Button>
              <p role="status" className="text-xs text-subtle tabular-nums">{folders.length} of {projectFolderLimit} selected</p>
            </div>
            {folders.length > 0 && <ul aria-label="Selected source folders" className="rule-t ui-dividers max-h-44 overflow-y-auto overscroll-contain px-2.5">
              {folders.map((folder, index) => <li key={folder.id} className="flex min-w-0 items-center gap-2.5 py-2">
                <span className="grid size-control shrink-0 place-items-center rounded-control bg-raised text-muted"><FolderIcon size={15} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="min-w-0 wrap-anywhere text-ui font-medium">{folder.name}</span>
                    {index === 0 && <span className="rounded-sm bg-raised px-1.5 text-caption text-muted">Working directory</span>}
                  </div>
                  {folder.parent && <p className="wrap-anywhere text-xs text-subtle">{folder.parent}</p>}
                </div>
                <Button type="button" className="size-control shrink-0 px-0! text-muted" disabled={pending}
                  aria-label={'Remove ' + projectFolderLabel(folder)}
                  onClick={() => {
                    setFolders((current) => current.filter(({ id }) => id !== folder.id));
                    requestAnimationFrame(() => addFoldersButton.current?.focus());
                  }}>
                  <XIcon size={14} />
                </Button>
              </li>)}
            </ul>}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-xs leading-relaxed">{error.message}</p>}
        <div className="rule-t flex flex-wrap justify-end gap-1.5 pt-3">
          <Button type="button" className="enabled:text-muted enabled:hover:text-ink" disabled={pending} onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            {add.isPending ? 'Creating project' : 'Create project'}
          </Button>
        </div>
      </form>
    </Modal>
  </>;
}
