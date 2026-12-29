import { useState } from 'react';
import { defaultCommitPrompt, preferenceLimits } from '@yokai/workbench-contract';
import { Button, Textarea, Notice, UndoIcon } from '@yokai/ui';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { SettingCard, SettingSection } from './rows';

/** The default is shown as text to edit. Saving it unchanged, or nothing, keeps following the default. */
export function CommitPromptField() {
  const { commitPrompt } = usePreferences();
  const save = useSetPreferences();
  const [draft, setDraft] = useState<string>();
  const saved = commitPrompt || defaultCommitPrompt;

  function store(value: string) {
    const next = value.trim() === defaultCommitPrompt ? '' : value.trim();
    if (next !== commitPrompt) save.mutate({ commitPrompt: next }, { onSuccess: () => setDraft(undefined) });
    else setDraft(undefined);
  }

  return <SettingSection label="Commit messages" id="settings-commit" note="Used when the agent writes one. Sent with the changes you checked."
    action={commitPrompt && <Button variant="secondary" onClick={() => { setDraft(undefined); save.mutate({ commitPrompt: '' }); }}><UndoIcon size={16} />Use the default</Button>}>
    <SettingCard><Textarea aria-label="Commit message prompt" className="block w-full rounded-none! px-4!" rows={4} maxLength={preferenceLimits.commitPrompt} value={draft ?? saved} onValueChange={setDraft}
      onBlur={() => { if (draft !== undefined) store(draft); }} /></SettingCard>
    {save.error ? <Notice form="line">{save.error.message}</Notice>
      : <p role="status" className="text-xs empty:absolute text-subtle">{draft !== undefined && draft !== saved && 'Saved when you leave the field.'}</p>}
  </SettingSection>;
}
