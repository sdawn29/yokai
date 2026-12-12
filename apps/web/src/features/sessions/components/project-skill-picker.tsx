import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { BaseButton, Button, Modal, Select } from '@yokai/ui';
import type { ProjectSkill } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { projectFolderLabel } from '../../projects/project-folder-label';

interface PickerProps {
  projectId: string;
  draft: string;
  limit: number;
  disabled?: boolean;
  onDraft(value: string): void;
}

const emptySelection = 'none';
const skillQueryOptions = { gcTime: 0, staleTime: Infinity, retry: false } as const;

function skillKey(skill: ProjectSkill) {
  return skill.folder.id + ':' + skill.name;
}

function SkillPreview({ projectId, draft, limit, disabled, onDraft, onClose }: PickerProps & { onClose(): void }) {
  const [selection, setSelection] = useState(emptySelection);
  const catalog = useQuery({
    ...skillQueryOptions, queryKey: ['projects', projectId, 'skills'],
    queryFn: ({ signal }) => workbenchClient.projects.listSkills(projectId, { signal }),
  });
  const available = catalog.data?.skills ?? [];
  const skill = available.find((item) => skillKey(item) === selection);
  const preview = useQuery({
    ...skillQueryOptions, queryKey: ['projects', projectId, 'skill', selection],
    enabled: Boolean(skill),
    queryFn: ({ signal }) => skill
      ? workbenchClient.projects.readSkill({ projectId, folderId: skill.folder.id, name: skill.name }, { signal })
      : Promise.reject(new Error('Choose a skill first.')),
  });
  const combined = preview.data === undefined ? undefined : draft.trim()
    ? draft + '\n\n' + preview.data : preview.data;
  const fits = combined !== undefined && combined.length <= limit;

  return <div className="mt-2.5 grid gap-2.5">
    {catalog.isPending && <p role="status" className="text-xs text-muted">Looking for project skills…</p>}
    {catalog.error && <p role="alert" className="text-ui">{catalog.error.message}</p>}
    {catalog.data && available.length === 0 && <p className="text-ui text-muted">No skills found in .agents/skills.</p>}
    {available.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <Select label="Skill" variant="pill" value={selection} onValueChange={setSelection} items={[
        { value: emptySelection, label: 'Choose a skill' },
        ...available.map((item) => ({ value: skillKey(item), label: item.name, detail: projectFolderLabel(item.folder) })),
      ]} />
      {skill && <span className="min-w-0 wrap-anywhere text-xs text-muted">{projectFolderLabel(skill.folder)}</span>}
    </div>}
    {catalog.data?.limited && <p role="status" className="text-xs text-muted">Showing a limited set of project skills.</p>}
    {skill && preview.isPending && <p role="status" className="text-xs text-muted">Loading skill text…</p>}
    {preview.error && <p role="alert" className="text-ui">{preview.error.message}</p>}
    {preview.data !== undefined && <pre aria-label="Skill text" tabIndex={0}
      className="ui-inset max-h-64 overflow-auto bg-inset/45 whitespace-pre-wrap wrap-anywhere p-2.5 text-xs leading-5">{preview.data}</pre>}
    {combined !== undefined && !fits && <p role="status" className="text-xs text-muted">
      The skill and draft exceed the {limit.toLocaleString()} character limit.
    </p>}
    <div className="rule-t flex flex-wrap justify-end gap-1.5 pt-2.5">
      <Button type="button" onClick={onClose}>Cancel</Button>
      <Button type="button" variant="primary" disabled={!fits || disabled}
        onClick={() => {
          if (combined !== undefined && fits && !disabled) {
            onDraft(combined);
            onClose();
          }
        }}>Insert into draft</Button>
    </div>
  </div>;
}

export function ProjectSkillPicker(props: PickerProps) {
  const [open, setOpen] = useState(false);
  return <>
    <BaseButton type="button" aria-haspopup="dialog" disabled={props.disabled} onClick={() => setOpen(true)}
      className="ui-press ui-pill cursor-pointer enabled:hover:bg-raised enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-50">Skills</BaseButton>
    <Modal title="Project skills" open={open} onOpenChange={setOpen}>
      {open && <SkillPreview {...props} onClose={() => setOpen(false)} />}
    </Modal>
  </>;
}
