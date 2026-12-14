import { HandIcon, LightningIcon, ListChecksIcon, PencilIcon, Select, ShieldWarningIcon } from '@yokai/ui';
import type { SelectTone } from '@yokai/ui';
import type { AgentModels } from '@yokai/workbench-contract';

/** How each mode looks and what it does, in the words that fit under its name. */
const looks: Record<string, { detail: string; tone: SelectTone; Icon: typeof HandIcon }> = {
  default: { detail: 'Asks before acting', tone: 'neutral', Icon: HandIcon },
  acceptEdits: { detail: 'Edits files without asking', tone: 'violet', Icon: PencilIcon },
  plan: { detail: 'Plans first, changes nothing', tone: 'info', Icon: ListChecksIcon },
  auto: { detail: 'Claude decides what to ask', tone: 'caution', Icon: LightningIcon },
  bypassPermissions: { detail: 'Skips every check', tone: 'danger', Icon: ShieldWarningIcon },
};

export function ModeSelect({ mode, value, disabled, onChange }: {
  mode: NonNullable<AgentModels['mode']>;
  value: string;
  disabled?: boolean;
  onChange(mode: string): void;
}) {
  return <Select label="Mode" variant="outline" side="top" align="end" value={value} disabled={disabled}
    items={mode.options.map(({ id, name }) => {
      const look = looks[id];
      return { value: id, label: name, ...(look && { detail: look.detail, tone: look.tone, icon: <look.Icon size={14} /> }) };
    })} onValueChange={onChange} />;
}
