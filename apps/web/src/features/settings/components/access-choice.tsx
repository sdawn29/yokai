import { CheckIcon, HandIcon, LightningIcon, PencilIcon, Radio, RadioGroup } from '@yokai/ui';
import type { DefaultAccessLevel } from '@yokai/workbench-contract';

const levels = [
  { value: 'ask', name: 'Ask', detail: 'Asks before editing or running', Icon: HandIcon },
  { value: 'edit', name: 'Accept edits', detail: 'Edits project files without asking', Icon: PencilIcon },
  { value: 'auto', name: 'Auto', detail: 'The agent decides what to ask', Icon: LightningIcon },
] as const satisfies readonly { value: DefaultAccessLevel; [key: string]: unknown }[];

/** The level a new thread starts with, each with what it does. */
export function AccessChoice({ value, onChange }: { value: DefaultAccessLevel; onChange(value: DefaultAccessLevel): void }) {
  return <RadioGroup aria-label="Access level for new threads" value={value} className="-mx-2 grid gap-0.5 py-2"
    onValueChange={(next) => {
      const chosen = levels.find((level) => level.value === next);
      if (chosen) onChange(chosen.value);
    }}>
    {levels.map(({ value: level, name, detail, Icon }) => <Radio key={level} value={level} aria-label={name}
      className="ui-press flex h-auto min-h-12 w-full items-start justify-start gap-3 rounded-control border-0 bg-transparent px-2 py-1 text-start hover:bg-raised aria-checked:bg-transparent aria-checked:hover:bg-raised">
      <Icon size={16} className="mt-0.5 shrink-0 text-muted" />
      <span className="grid min-w-0 flex-1">
        <span className="text-ui font-medium text-ink">{name}</span><span className="text-xs text-muted">{detail}</span>
      </span>
      {level === value && <CheckIcon size={16} className="mt-0.5 shrink-0 text-ink" />}
    </Radio>)}
  </RadioGroup>;
}
