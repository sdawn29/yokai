import { useState } from 'react';
import { preferenceLimits } from '@yokai/workbench-contract';
import { Textarea, Notice } from '@yokai/ui';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { SettingCard, SettingSection } from './rows';

export function InstructionsField() {
  const { instructions } = usePreferences();
  const save = useSetPreferences();
  const [draft, setDraft] = useState<string>();

  return <SettingSection label="Your instructions" id="settings-instructions" note="Sent with the first message of each agent session.">
    <SettingCard><Textarea aria-label="Your instructions" className="block w-full rounded-none! px-4!" rows={8} maxLength={preferenceLimits.instructions} value={draft ?? instructions}
      placeholder="For example: keep replies short, and ask before adding a dependency." onValueChange={setDraft}
      onBlur={() => { if (draft !== undefined && draft !== instructions) save.mutate({ instructions: draft }); }} /></SettingCard>
    {save.error ? <Notice form="line">{save.error.message}</Notice>
      : <p role="status" className="text-xs empty:absolute text-subtle">{draft !== undefined && draft !== instructions && 'Saved when you leave the field.'}</p>}
  </SettingSection>;
}
