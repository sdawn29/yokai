import { HandIcon, LightningIcon, PencilIcon, Select, ShieldWarningIcon } from '@yokai/ui';
import type { AccessLevel, Actions } from '@yokai/workbench-contract';

/** The same four levels for every external agent, with what each one does. */
const levels = {
  ask: { name: 'Ask', detail: 'Asks before editing or running', tone: 'neutral', Icon: HandIcon },
  edit: { name: 'Accept edits', detail: 'Edits project files without asking', tone: 'violet', Icon: PencilIcon },
  auto: { name: 'Auto', detail: 'The agent decides what to ask', tone: 'caution', Icon: LightningIcon },
  full: { name: 'Full access', detail: 'Edits and runs anything without asking', tone: 'danger', Icon: ShieldWarningIcon },
} as const;

export interface AccessChoice {
  value: AccessLevel;
  /** Levels that behave as Ask with this agent and model. */
  asks: readonly AccessLevel[];
  disabled?: boolean;
  onChange(level: AccessLevel): void;
}

/** One row per level, as the control in the composer shows it. */
export function accessOptions(asks: readonly AccessLevel[]) {
  return (Object.keys(levels) as AccessLevel[]).map((value) => {
    const { name, detail, tone, Icon } = levels[value];
    const asking = asks.includes(value);
    return { value, tone, label: asking ? `${name} · asks` : name, detail: asking ? 'Not available here, so it asks' : detail, icon: <Icon size={16} /> };
  });
}

/** The levels that ask before a thread exists. A model's own answer on Auto replaces the default model's. */
export function catalogAsks(catalog: Actions['listAgentModels']['result'] | undefined, modelId = catalog?.current): readonly AccessLevel[] {
  const asks = catalog?.asksAt ?? [];
  if (!catalog?.modelsWithoutAuto || !modelId) return asks;
  const others = asks.filter((level) => level !== 'auto');
  return catalog.modelsWithoutAuto.includes(modelId) ? [...others, 'auto'] : others;
}

/** Asking is the default, so only a level that loosens it is spelled out. */
export function AccessSelect({ value, asks, disabled, onChange }: AccessChoice) {
  const items = accessOptions(asks);
  return <Select label="Access" variant="chip" side="top" align="start" iconOnly={value === 'ask'} value={value} disabled={disabled}
    hint={{ text: `Access: ${items.find((item) => item.value === value)?.label}` }} items={items} onValueChange={(next) => onChange(next as AccessLevel)} />;
}
