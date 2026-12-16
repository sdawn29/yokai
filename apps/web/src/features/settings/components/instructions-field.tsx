import { useState } from 'react';
import { preferenceLimits } from '@yokai/workbench-contract';
import { TextareaField } from '@yokai/ui';
import { usePreferences, useSetPreferences } from '../../../app/preferences';

export function InstructionsField() {
  const { instructions } = usePreferences();
  const save = useSetPreferences();
  const [draft, setDraft] = useState<string>();

  return <div className="grid gap-1">
    <TextareaField label="Your instructions" rows={8} maxLength={preferenceLimits.instructions} value={draft ?? instructions}
      placeholder="For example: keep replies short, and ask before adding a dependency." onValueChange={setDraft}
      onBlur={() => { if (draft !== undefined && draft !== instructions) save.mutate({ instructions: draft }); }} />
    <p role="status" className="text-xs text-subtle">{save.error ? save.error.message
      : draft !== undefined && draft !== instructions ? 'Saved when you leave the field.' : 'Sent with the first message of each agent session.'}</p>
  </div>;
}
