import type { ReactElement, ReactNode } from 'react';
import {
  Select as SdkSelect, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectItemIndicator,
  SelectLabel, SelectTrigger, SelectValue,
} from '@ui-sdk/react/select';
import { Chevron } from '../chevron/chevron';
import { CheckIcon } from '../icons';
import { Hinted, Tooltip } from '../tooltip/tooltip';

/** Text and selected-row classes for an item whose color says what state choosing it means. */
const tones = {
  neutral: { text: 'text-ink', selected: 'data-selected:bg-raised' },
  info: { text: 'text-info', selected: 'data-selected:bg-info-soft' },
  violet: { text: 'text-violet', selected: 'data-selected:bg-violet-soft' },
  caution: { text: 'text-caution', selected: 'data-selected:bg-caution-soft' },
  danger: { text: 'text-danger', selected: 'data-selected:bg-danger-soft' },
};
export type SelectTone = keyof typeof tones;

export function Select({ label, hint, value, items, onValueChange, disabled, icon, side = 'bottom', align = 'start', variant = 'quiet', iconOnly = false }: {
  label: string;
  /** Shown on hovering the trigger, with the key that opens it. */
  hint?: { text: string; shortcut?: string };
  value: string;
  /** An item with an icon reads as two lines, and its tone marks it when chosen instead of a tick. */
  items: { value: string; label: string; detail?: string; icon?: ReactNode; tone?: SelectTone }[];
  onValueChange(value: string): void;
  disabled?: boolean;
  icon?: ReactNode;
  side?: 'top' | 'bottom';
  align?: 'start' | 'end';
  /** quiet: text only; filled: a choice in Settings, with a chevron; chip: a control in the composer's footer. */
  variant?: 'quiet' | 'filled' | 'chip';
  /** Shows only the chosen item's icon, with the words in `hint`. */
  iconOnly?: boolean;
}) {
  const chosen = items.find((item) => item.value === value);
  const tone = chosen?.tone && tones[chosen.tone].text;
  const triggerIcon = chosen?.icon ?? icon;
  // An icon alone always says its name; words need a tooltip only to teach their key.
  const wrap = (trigger: ReactElement) => variant === 'chip' && hint ? <Tooltip text={hint.text} shortcut={hint.shortcut}>{trigger}</Tooltip> : <Hinted hint={hint}>{trigger}</Hinted>;
  return <SdkSelect presentation="auto" items={items} value={value} disabled={disabled}
    onValueChange={(next) => { if (typeof next === 'string') onValueChange(next); }}>
    <SelectLabel className="sr-only">{label}</SelectLabel>
    {wrap(<SelectTrigger
      data-tone={chosen?.tone}
      className={[
        'ui-press min-w-0 max-w-48 justify-start font-medium after:content-none enabled:hover:bg-raised enabled:hover:text-ink data-open:bg-selected data-open:text-ink disabled:opacity-60',
        variant === 'chip' ? 'ui-chip'
          : 'inline-flex h-control items-center gap-2 rounded-control border-0 px-3 text-xs ' + (variant === 'filled' ? 'min-w-24 bg-selected text-ink' : 'bg-transparent text-muted'),
      ].join(' ')}>
      {triggerIcon && <span key={value} className={'ui-feedback grid shrink-0 place-items-center ' + (tone ?? 'text-muted')} aria-hidden="true">{triggerIcon}</span>}
      <SelectValue className={'min-w-0 truncate motion-safe:transition-colors ' + (iconOnly ? 'sr-only ' : variant === 'chip' ? 'ui-chip-words ' : '') + (tone ?? '')} />
      {variant === 'filled' && <span className="ms-auto text-subtle"><Chevron /></span>}
    </SelectTrigger>)}
    <SelectContent side={side} align={align} sideOffset={5} collisionPadding={12}
      className={[
        'ui-overlay-surface ui-popup-motion ui-edge group/select z-50 h-auto max-h-[min(21rem,var(--available-height,21rem))] w-max max-w-[min(24rem,var(--available-width,100vw))] overflow-auto overscroll-contain rounded-field p-1 shadow-overlay',
        variant === 'filled' ? 'min-w-[min(max(14rem,var(--anchor-width,0px)),var(--available-width,100vw))]'
          : 'min-w-[min(max(11rem,var(--anchor-width,0px)),var(--available-width,100vw))]',
      ].join(' ')}>
      <SelectGroup>
        <SelectGroupLabel className="block px-2 py-1 text-xs font-medium text-muted">{label}</SelectGroupLabel>
        {items.map((item) => item.icon ? <SelectItem value={item.value} label={item.label} key={item.value} data-tone={item.tone}
          className={'flex items-start gap-2 rounded-control px-2 py-1 data-highlighted:bg-selected group-data-[modality=keyboard]/select:data-highlighted:ui-focus-ring ' + tones[item.tone ?? 'neutral'].selected}>
          <span aria-hidden="true" className={'mt-0.5 grid shrink-0 place-items-center ' + tones[item.tone ?? 'neutral'].text}>{item.icon}</span>
          <span className="grid min-w-0 flex-1">
            <span className={'text-ui font-medium wrap-break-word ' + (item.value === value ? tones[item.tone ?? 'neutral'].text : '')}>{item.label}</span>
            {item.detail && <span className="text-caption text-muted wrap-anywhere">{item.detail}</span>}
          </span>
        </SelectItem> : <SelectItem value={item.value} label={item.label} key={item.value}
          className="flex min-h-control items-center gap-2 rounded-control px-2 py-1 text-ui data-highlighted:bg-selected data-selected:font-medium group-data-[modality=keyboard]/select:data-highlighted:ui-focus-ring">
          <span className="min-w-0 flex-1 whitespace-normal wrap-break-word">{item.label}</span>
          {item.detail && <span className="min-w-0 max-w-28 wrap-anywhere font-mono text-caption text-muted">{item.detail}</span>}
          <span className="grid size-4 shrink-0 place-items-center">
            <SelectItemIndicator><CheckIcon size={16} /></SelectItemIndicator>
          </span>
        </SelectItem>)}
      </SelectGroup>
    </SelectContent>
  </SdkSelect>;
}
