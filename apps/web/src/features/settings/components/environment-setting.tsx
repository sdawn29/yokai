import { useState } from 'react';
import type { Project } from '@yokai/workbench-contract';
import { Notice } from '@yokai/ui';
import { draftOf, EnvironmentFields, readDraft, useUpdateProject } from '../../projects';
import type { EnvironmentDraft } from '../../projects';
import { SettingCard, SettingSection } from './rows';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Kept as each field is left. What cannot be kept yet stays here and says what is missing. */
export function EnvironmentSetting({ project }: { project: Project }) {
  const update = useUpdateProject();
  const [draft, setDraft] = useState(() => draftOf(project.environment));
  const read = readDraft(draft);
  const saved = project.environment ?? {};

  function store(value: EnvironmentDraft) {
    const { environment } = { environment: undefined, ...readDraft(value) };
    if (environment && !same(environment, saved)) update.mutate({ id: project.id, environment });
  }

  return <SettingSection label="Environment" id="settings-project-environment">
    <SettingCard className="@container px-4 py-1"><EnvironmentFields value={draft} onChange={setDraft} onDone={store} /></SettingCard>
    {update.error ? <Notice form="line">{update.error.message}</Notice>
      : <p role="status" className="text-xs empty:absolute text-subtle">{read.problem ?? (!same(read.environment, saved) && !update.isPending && 'Saved when you leave the field.')}</p>}
  </SettingSection>;
}
