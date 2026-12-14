import type { ReactNode } from 'react';
import {
  Select as SdkSelect, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectItemIndicator,
  SelectLabel, SelectTrigger, SelectValue,
} from '@ui-sdk/react/select';
import { CheckIcon } from '../icons';
import { Hinted } from '../tooltip/tooltip';

export function Select({ label, hint, value, items, onValueChange, disabled, icon, side = 'bottom', align = 'start', variant = 'quiet' }: {
  label: string;
  /** Shown on hovering the trigger, with the key that opens it. */
  hint?: { text: string; shortcut?: string };
  value: string;
  items: { value: string; label: string; detail?: string }[];
  onValueChange(value: string): void;
  disabled?: boolean;
  icon?: ReactNode;
  side?: 'top' | 'bottom';
  align?: 'start' | 'end';
  /** quiet: text only; filled: a selected fill; outline: the composer's outlined chip. */
  variant?: 'quiet' | 'filled' | 'outline';
}) {
  return <SdkSelect items={items} value={value} disabled={disabled}
    onValueChange={(next) => { if (typeof next === 'string') onValueChange(next); }}>
    <SelectLabel className="sr-only">{label}</SelectLabel>
    <Hinted hint={hint}><SelectTrigger
      className={[
        'ui-press min-w-0 max-w-48 justify-start font-medium after:content-none enabled:hover:bg-raised enabled:hover:text-ink data-open:bg-selected data-open:text-ink disabled:opacity-60',
        variant === 'outline' ? 'ui-chip'
          : 'inline-flex h-control items-center gap-1.5 rounded-control border-0 px-2.5 text-xs ' + (variant === 'filled' ? 'bg-selected text-ink' : 'bg-transparent text-muted'),
      ].join(' ')}>
      {icon && <span className="grid shrink-0 place-items-center text-muted" aria-hidden="true">{icon}</span>}
      <SelectValue className="min-w-0 truncate" />
    </SelectTrigger></Hinted>
    <SelectContent side={side} align={align} sideOffset={5} collisionPadding={12}
      className={[
        'ui-overlay-surface ui-popup-motion ui-edge group/select z-50 h-auto max-h-[min(21rem,var(--available-height,21rem))] w-max max-w-[min(24rem,var(--available-width,100vw))] overflow-auto overscroll-contain rounded-surface p-1.5 shadow-overlay',
        variant === 'filled' ? 'min-w-[min(max(14rem,var(--anchor-width,0px)),var(--available-width,100vw))]'
          : 'min-w-[min(max(11rem,var(--anchor-width,0px)),var(--available-width,100vw))]',
      ].join(' ')}>
      <SelectGroup>
        <SelectGroupLabel className="block px-2.5 py-1 text-xs font-medium text-muted">{label}</SelectGroupLabel>
        {items.map((item) => <SelectItem value={item.value} label={item.label} key={item.value}
          className="flex min-h-control items-center gap-2 rounded-control px-2.5 py-1.5 text-ui leading-4 data-highlighted:bg-selected data-selected:font-medium group-data-[modality=keyboard]/select:data-highlighted:ui-focus-ring">
          <span className="min-w-0 flex-1 whitespace-normal wrap-break-word">{item.label}</span>
          {item.detail && <span className="min-w-0 max-w-28 wrap-anywhere font-mono text-caption leading-3 text-muted">{item.detail}</span>}
          <span className="grid size-3.5 shrink-0 place-items-center">
            <SelectItemIndicator><CheckIcon size={12} /></SelectItemIndicator>
          </span>
        </SelectItem>)}
      </SelectGroup>
    </SelectContent>
  </SdkSelect>;
}
