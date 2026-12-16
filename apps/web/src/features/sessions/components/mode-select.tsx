import { HandIcon, LightningIcon, ListChecksIcon, PencilIcon, Select, ShieldWarningIcon } from '@yokai/ui';
import type { SelectTone } from '@yokai/ui';
import type { AgentModels } from '@yokai/workbench-contract';

/** How each mode looks and what it does, in the words that fit under its name. */
const looks: Record<string, { detail: string; tone: SelectTone; Icon: typeof HandIcon }> = {
  'read-only': { detail: 'Inspect files without editing', tone: 'neutral', Icon: HandIcon },
  'workspace-write': { detail: 'Edit workspace files. Ask before accessing the network or writing elsewhere.', tone: 'violet', Icon: PencilIcon },
  'danger-full-access': { detail: 'Unrestricted file and network access without Codex approval prompts.', tone: 'danger', Icon: ShieldWarningIcon },
  default: { detail: 'Asks before acting', tone: 'neutral', Icon: HandIcon },
  acceptEdits: { detail: 'Edits files without asking', tone: 'violet', Icon: PencilIcon },
  plan: { detail: 'Plans first, changes nothing', tone: 'info', Icon: ListChecksIcon },
  auto: { detail: 'The agent decides what to ask', tone: 'caution', Icon: LightningIcon },
  bypassPermissions: { detail: 'Skips every check', tone: 'danger', Icon: ShieldWarningIcon },
};

/** The words under a mode's name, when it has any. */
export function modeDetail(id: string) {
  return id.startsWith('permission-profile:') ? 'Custom Codex permission profile' : Object.hasOwn(looks, id) ? looks[id]!.detail : undefined;
}

export function ModeSelect({ mode, value, disabled, onChange }: {
  mode: NonNullable<AgentModels['mode']>;
  value: string;
  disabled?: boolean;
  onChange(mode: string): void;
}) {
  return <Select label="Mode" variant="outline" side="top" align="end" value={value} disabled={disabled}
    items={mode.options.map(({ id, name }) => {
      const look = id.startsWith('permission-profile:')
        ? { detail: 'Custom Codex permission profile', tone: 'caution' as const, Icon: ShieldWarningIcon }
        : Object.hasOwn(looks, id) ? looks[id] : undefined;
      return { value: id, label: name, ...(look && { detail: look.detail, tone: look.tone, icon: <look.Icon size={14} /> }) };
    })} onValueChange={onChange} />;
}
