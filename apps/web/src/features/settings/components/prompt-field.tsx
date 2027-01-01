import { useId, useState } from 'react';
import { defaultCommitPrompt, defaultRequestPrompt, preferenceLimits } from '@yokai/workbench-contract';
import { Button, Textarea, Notice, UndoIcon } from '@yokai/ui';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { SettingCard, SettingSection } from './rows';

const prompts = {
  commitPrompt: { label: 'Commit messages', name: 'Commit message prompt', note: 'Used when the agent writes one. Sent with the changes you checked.', start: defaultCommitPrompt },
  requestPrompt: { label: 'Pull request text', name: 'Pull request prompt', note: 'What the agent is asked. Sent with the commits and the diff.', start: defaultRequestPrompt },
};

/** The default is shown as text to edit. Saving it unchanged, or nothing, keeps following the default. */
export function PromptField({ of }: { of: keyof typeof prompts }) {
  const id = useId();
  const { label, name, note, start } = prompts[of];
  const stored = usePreferences()[of];
  const save = useSetPreferences();
  const [draft, setDraft] = useState<string>();
  const saved = stored || start;

  function store(value: string) {
    const next = value.trim() === start ? '' : value.trim();
    if (next !== stored) save.mutate({ [of]: next }, { onSuccess: () => setDraft(undefined) });
    else setDraft(undefined);
  }

  return <SettingSection label={label} id={id} note={note}
    action={stored && <Button variant="secondary" onClick={() => { setDraft(undefined); save.mutate({ [of]: '' }); }}><UndoIcon size={16} />Use the default</Button>}>
    <SettingCard><Textarea aria-label={name} className="block w-full rounded-none! px-4!" rows={4} maxLength={preferenceLimits[of]} value={draft ?? saved} onValueChange={setDraft}
      onBlur={() => { if (draft !== undefined) store(draft); }} /></SettingCard>
    {save.error ? <Notice form="line">{save.error.message}</Notice>
      : <p role="status" className="text-xs empty:absolute text-subtle">{draft !== undefined && draft !== saved && 'Saved when you leave the field.'}</p>}
  </SettingSection>;
}
