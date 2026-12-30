import { useState } from 'react';
import { environmentLimits } from '@yokai/workbench-contract';
import type { Project } from '@yokai/workbench-contract';
import { Button, Modal, Notice, TextField } from '@yokai/ui';
import { useUpdateProject } from '../../../projects';

/** The project's command, set or changed without leaving the thread. */
export function SetupDialog({ project, onClose, onStart }: { project: Project; onClose(): void; onStart(): void }) {
  const update = useUpdateProject();
  const saved = project.environment?.devServer ?? '';
  const [draft, setDraft] = useState(saved);
  const given = draft.trim();
  const save = (start: boolean) => update.mutate({ id: project.id, environment: { ...project.environment, devServer: given } }, {
    onSuccess: () => {
      onClose();
      if (start) onStart();
    },
  });
  return <Modal open title={saved ? 'Edit dev server' : 'Set up dev server'} onOpenChange={(open) => { if (!open) onClose(); }}>
    <form className="mt-3 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (given && !update.isPending) save(true); }}>
      <p className="text-ui text-muted">Every thread in {project.name} uses this command.</p>
      <div className="grid gap-1">
        <TextField autoFocus label="Command" value={draft} maxLength={environmentLimits.command} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder="pnpm dev" className="font-mono! text-xs!"
          onChange={(event) => setDraft(event.currentTarget.value)} />
        <p className="text-xs text-muted">Each worktree gets a free port in <code className="font-mono">$PORT</code>.</p>
      </div>
      {update.error && <Notice form="line">{update.error.message}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="button" variant="secondary" disabled={!given || update.isPending} onClick={() => save(false)}>Save</Button>
        <Button type="submit" variant="primary" disabled={!given || update.isPending}>Save and start</Button>
      </div>
    </form>
  </Modal>;
}
