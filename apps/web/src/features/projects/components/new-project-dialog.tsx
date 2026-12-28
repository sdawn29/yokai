import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ActionMenu, Button, EllipsisIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, IconButton, Modal, Notice, PlainButton, Spinner, TextField, XIcon,
} from '@yokai/ui';
import { projectFolderLimit, projectNameLimit } from '@yokai/workbench-contract';
import type { Project, ProjectFolder } from '@yokai/workbench-contract';
import { useAddProject, usePickProjectFolders } from '../data/project-queries';
import { draftOf, readDraft } from '../model/environment-draft';
import { projectFolderLabel } from '../project-folder-label';
import { EnvironmentFields } from './environment-fields';
import { useHint, useShortcut } from '../../shortcuts';

/** A named part of the dialog, under a rule, with its action beside the name. */
function Section({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="rule-t grid min-w-0 gap-1 py-3">
    <div className="flex min-h-control items-center justify-between gap-3">
      <h3 id={id} className="m-0 text-ui font-semibold">{label}</h3>
      {action}
    </div>
    {children}
  </section>;
}

/** Opens on one step, choosing folders. The name, the folders and the optional environment follow once there is one. */
export function NewProjectDialog({ onCreated, control }: {
  onCreated(project: Project): void;
  /** Opened from elsewhere, with no button or shortcut of its own. */
  control?: { open: boolean; onClose(): void };
}) {
  const [opened, setOpen] = useState(false);
  const open = control?.open ?? opened;
  const [typed, setTyped] = useState<string>();
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [draft, setDraft] = useState(draftOf);
  const nameField = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const pick = usePickProjectFolders();
  const add = useAddProject();
  const pending = pick.isPending || add.isPending;
  const started = folders.length > 0;
  const full = folders.length >= projectFolderLimit;
  // The name follows the first folder until it is typed.
  const name = typed ?? folders[0]?.name ?? '';
  const read = readDraft(draft);
  const missing = !name.trim() ? 'Enter a name' : read.problem;

  // The field is drawn with the first folder, so it is ready to be typed over once it is there.
  useEffect(() => {
    if (!started) return;
    nameField.current?.focus();
    nameField.current?.select();
  }, [started]);

  useShortcut('project.new', control ? undefined : () => setOpen(true));
  const hint = useHint('project.new');

  function close() {
    setOpen(false);
    control?.onClose();
    setTyped(undefined);
    setFolders([]);
    setDraft(draftOf());
    pick.reset();
    add.reset();
  }

  function addFolders() {
    add.reset();
    pick.mutate({ retainedIds: folders.map(({ id }) => id) }, { onSuccess: (selected) => {
      if (selected) setFolders(selected);
    } });
  }

  function change(next: ProjectFolder[]) {
    add.reset();
    setFolders(next);
    requestAnimationFrame(() => addButton.current?.focus());
  }

  return <>
    {!control && <IconButton label="Add project" shortcut={hint.text} side="right" aria-haspopup="dialog" aria-keyshortcuts={hint.aria} onClick={() => setOpen(true)}>
      <FolderAddIcon size={16} />
    </IconButton>}
    <Modal title="New project" layout="sections" open={open} dismissible={!pending}
      onOpenChange={(next) => { if (!next) close(); }}>
      <form className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]" onSubmit={(event) => {
        event.preventDefault();
        if (!started || pending || missing || read.problem !== undefined) return;
        add.mutate({ name: name.trim(), folderIds: folders.map(({ id }) => id), ...(Object.keys(read.environment).length && { environment: read.environment }) }, {
          onSuccess: (project) => {
            close();
            onCreated(project);
          },
        });
      }}>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 @md:px-6">
          {!started ? <PlainButton ref={addButton} type="button" disabled={pending} onClick={addFolders}
            className="ui-squircle mb-4 grid w-full cursor-pointer justify-items-center gap-3 rounded-surface border-0 bg-inset px-4 py-8 text-center text-ink hover:bg-raised motion-safe:transition-colors @md:mb-6">
            <span className="ui-emblem" aria-hidden="true"><FolderAddIcon size={16} /></span>
            <span className="grid gap-1">
              <span className="text-sm font-semibold">Choose folders</span>
              <span className="text-ui text-muted">Agents work in the folders you add</span>
            </span>
          </PlainButton> : <>
            <div className="pb-4"><TextField ref={nameField} label="Name" value={name} maxLength={projectNameLimit} autoComplete="off" disabled={add.isPending} onValueChange={setTyped} /></div>
            <Section label="Folders" action={<span className="flex items-center gap-3">
              {full && <span className="text-xs text-muted">{projectFolderLimit} is the most</span>}
              <Button ref={addButton} type="button" variant="secondary" disabled={pending || full} onClick={addFolders}><FolderAddIcon size={16} />Add folders</Button>
            </span>}>
              <ul role="list" aria-label="Folders" className="ui-dividers m-0 list-none p-0">
                {folders.map((folder, index) => <li key={folder.id} className="flex min-w-0 items-center gap-3 py-1">
                  <span className="grid h-control shrink-0 place-items-center self-start text-subtle">{index === 0 ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}</span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1">
                    <span className="min-w-0 text-ui font-medium wrap-anywhere">{folder.name}</span>
                    {folder.parent && <span className="min-w-0 text-xs text-muted wrap-anywhere">in {folder.parent}</span>}
                  </span>
                  {index === 0 && folders.length > 1 && <span className="shrink-0 text-xs text-muted">Primary</span>}
                  <ActionMenu label={`Actions for ${projectFolderLabel(folder)}`} hint="Folder actions" trigger={<EllipsisIcon size={16} />}
                    items={[
                      { value: 'primary', label: 'Make primary', icon: <FolderOpenIcon size={16} />, detail: 'Agents and the terminal start here', disabled: pending || index === 0 },
                      { value: 'remove', label: 'Remove', icon: <XIcon size={16} />, separated: true, disabled: pending },
                    ]}
                    onAction={(value) => {
                      const rest = folders.filter(({ id }) => id !== folder.id);
                      change(value === 'primary' ? [folder, ...rest] : rest);
                    }} />
                </li>)}
              </ul>
            </Section>
            <Section label="Environment"><EnvironmentFields value={draft} disabled={add.isPending} onChange={setDraft} /></Section>
          </>}
        </div>
        <div className="rule-t grid gap-3 px-4 py-3 @md:px-6 @md:py-4">
          {add.error ? <Notice title="The project was not created">{add.error.message}</Notice> : pick.error && <Notice>{pick.error.message}</Notice>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {started && missing && <p role="status" className="m-0 me-auto text-xs text-muted">{missing}</p>}
            <Button type="button" variant="secondary" disabled={pending} onClick={close}>Cancel</Button>
            {started && <Button type="submit" variant="primary" disabled={pending || Boolean(missing)}>
              {add.isPending && <Spinner />}{add.isPending ? 'Creating project' : 'Create project'}</Button>}
          </div>
        </div>
      </form>
    </Modal>
  </>;
}
