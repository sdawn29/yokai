import type { ReactNode } from 'react';
import {
  Select as SdkSelect, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectItemIndicator,
  SelectLabel, SelectTrigger, SelectValue,
} from '@ui-sdk/react/select';
import { CheckIcon } from '../icons';

export function Select({ label, value, items, onValueChange, disabled, icon, side = 'bottom', align = 'start', variant = 'quiet' }: {
  label: string;
  value: string;
  items: { value: string; label: string; detail?: string }[];
  onValueChange(value: string): void;
  disabled?: boolean;
  icon?: ReactNode;
  side?: 'top' | 'bottom';
  align?: 'start' | 'end';
  variant?: 'quiet' | 'pill';
}) {
  return <SdkSelect items={items} value={value} disabled={disabled}
    onValueChange={(next) => { if (typeof next === 'string') onValueChange(next); }}>
    <SelectLabel className="sr-only">{label}</SelectLabel>
    <SelectTrigger
      className={[
        'ui-control inline-flex h-control min-w-0 max-w-48 items-center justify-start gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium after:content-none enabled:hover:bg-action enabled:hover:text-ink data-open:bg-action data-open:text-ink disabled:opacity-60',
        variant === 'pill' ? 'bg-selected text-ink' : 'bg-transparent text-muted',
      ].join(' ')}>
      {icon && <span className="grid shrink-0 place-items-center text-muted" aria-hidden="true">{icon}</span>}
      <SelectValue className="min-w-0 truncate" />
    </SelectTrigger>
    <SelectContent side={side} align={align} sideOffset={5} collisionPadding={12}
      className={[
        'ui-edge ui-squircle group/select z-50 h-auto max-h-[min(21rem,var(--available-height,21rem))] w-max max-w-[min(24rem,var(--available-width,100vw))] overflow-auto overscroll-contain rounded-surface bg-panel p-1.5 text-ink shadow-[0_10px_28px_#0009]',
        variant === 'pill' ? 'min-w-[min(max(14rem,var(--anchor-width,0px)),var(--available-width,100vw))]'
          : 'min-w-[min(max(11rem,var(--anchor-width,0px)),var(--available-width,100vw))]',
      ].join(' ')}>
      <SelectGroup>
        <SelectGroupLabel className="block px-2.5 py-1 text-xs font-medium text-muted">{label}</SelectGroupLabel>
        {items.map((item) => <SelectItem value={item.value} label={item.label} key={item.value}
          className="flex min-h-control items-center gap-2 rounded-control px-2.5 py-1.5 text-[13px] leading-4 outline-focus -outline-offset-1 data-highlighted:bg-selected data-selected:font-medium group-data-[modality=keyboard]/select:data-highlighted:outline">
          <span className="min-w-0 flex-1 whitespace-normal wrap-break-word">{item.label}</span>
          {item.detail && <span className="min-w-0 max-w-28 wrap-anywhere font-mono text-[10px] leading-3 text-muted">{item.detail}</span>}
          <span className="grid size-3.5 shrink-0 place-items-center">
            <SelectItemIndicator><CheckIcon size={12} /></SelectItemIndicator>
          </span>
        </SelectItem>)}
      </SelectGroup>
    </SelectContent>
  </SdkSelect>;
}
