import type { ReactNode } from 'react';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';

/** One of a few short choices, all in view. */
export function Segments<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string; icon?: ReactNode }[]; onChange(value: T): void;
}) {
  return <SegmentedControl aria-label={label} value={value} className="relative isolate flex w-fit shrink-0 gap-0.5 rounded-control border-0 bg-inset p-0.5"
    onValueChange={(next) => {
      const chosen = options.find((option) => option.value === next);
      if (chosen) onChange(chosen.value);
    }}>
    <SegmentedControlIndicator className="segment-selection" />
    {options.map((option) => <SegmentedControlItem key={option.value} value={option.value}
      className="ui-control inline-flex h-6 min-h-6 items-center justify-center gap-2 rounded-md border-0 bg-transparent px-3 text-xs text-muted hover:text-ink aria-checked:font-semibold aria-checked:text-ink">{option.icon}{option.label}</SegmentedControlItem>)}
  </SegmentedControl>;
}
