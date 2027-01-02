import { Fragment, type ReactNode } from 'react';
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuSub, MenuSubContent,
  MenuSubTrigger, MenuTrigger } from '@ui-sdk/react/menu';
import { Keycaps } from '../keycaps/keycaps';
import { CheckIcon, ChevronRightIcon } from '../icons';
import { iconButtonClass, quietIconButton } from '../icon-button/icon-button';
import { Tooltip } from '../tooltip/tooltip';

const tones = { neutral: 'text-ink', violet: 'text-violet', caution: 'text-caution', danger: 'text-danger' };

export interface ActionMenuChoice {
  value: string;
  label: string;
  icon: ReactNode;
  tone: keyof typeof tones;
}

export interface ActionMenuItem {
  value: string;
  label: string;
  /** Why the action is unavailable, or what it affects. */
  detail?: string;
  /** Sits before the label, in a column the labels share. */
  icon?: ReactNode;
  /** Starts a new group, under a rule. */
  separated?: boolean;
  /** The key that runs the same action, at the end of the row. */
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  /** Set it, either way, for a setting the row switches on and off. */
  checked?: boolean;
  /** One setting of several. The row names the chosen one and opens the rest to its side. */
  choices?: { value: string; options: readonly ActionMenuChoice[]; onChoose(value: string): void };
}

export const menuSurface = 'ui-overlay-surface ui-popup-motion ui-edge z-50 rounded-field shadow-overlay';
const popup = `${menuSurface} min-w-52 max-w-72 p-1`;
export const rowClass = 'flex min-h-control cursor-pointer items-center gap-2 rounded-control px-2 py-1 text-ui data-highlighted:bg-selected data-disabled:cursor-default data-disabled:text-subtle';
export const iconColumn = 'grid size-4 shrink-0 place-items-center';

/** The end of a chosen row. Not MenuItemIndicator: web.css pins that over the leading icon. */
export function Tick({ on }: { on: boolean }) {
  return <span aria-hidden="true" className={`${iconColumn} text-ink`}>{on && <CheckIcon size={16} />}</span>;
}

function ChoiceRow({ item }: { item: ActionMenuItem & { choices: NonNullable<ActionMenuItem['choices']> } }) {
  const { value, options, onChoose } = item.choices;
  const chosen = options.find((option) => option.value === value);
  return <MenuSub>
    <MenuSubTrigger disabled={item.disabled} className={rowClass}>
      {(chosen || item.icon) && <span aria-hidden="true" className={`${iconColumn} ${chosen ? tones[chosen.tone] : 'text-subtle'}`}>{chosen?.icon ?? item.icon}</span>}
      <span className="min-w-0 flex-1">{item.label}</span>
      <span className="text-xs text-muted">{chosen?.label}</span>
      {item.shortcut && <Keycaps keys={item.shortcut} />}
      {/* The trailing slot holds a direct child svg: otherwise web.css adds an arrow of its own, which splits the free space. */}
      <ChevronRightIcon aria-hidden="true" size={16} className="shrink-0 text-subtle" />
    </MenuSubTrigger>
    <MenuSubContent sideOffset={4} collisionPadding={12} className={popup}>
      <MenuRadioGroup aria-label={item.label} value={value} onValueChange={(next) => onChoose(String(next))}>
        {options.map((option) => <MenuRadioItem key={option.value} value={option.value} closeOnSelect className={rowClass}>
          <span aria-hidden="true" className={`${iconColumn} ${tones[option.tone]}`}>{option.icon}</span>
          <span className="min-w-0 flex-1">{option.label}</span>
          <Tick on={option.value === value} />
        </MenuRadioItem>)}
      </MenuRadioGroup>
    </MenuSubContent>
  </MenuSub>;
}

/** A short list of actions behind an icon button. */
export function ActionMenu({ label, hint = label, shortcut, trigger, triggerId, size = 'control', side = 'bottom', align = 'end', items, onAction }: {
  label: string;
  /** Shown on hovering the trigger, in place of its name. */
  hint?: string;
  /** The key that opens the menu, shown in the hint. */
  shortcut?: string;
  trigger: ReactNode;
  triggerId?: string;
  /** main matches the composer's send button. */
  size?: 'control' | 'main';
  side?: 'top' | 'bottom';
  align?: 'start' | 'end';
  items: readonly ActionMenuItem[];
  /** For a row with `checked`, choosing it asks to switch it. */
  onAction(value: string): void;
}) {
  const button = <MenuTrigger id={triggerId} type="button" aria-label={label}
    className={`${iconButtonClass} ${quietIconButton} ${size === 'main' ? 'size-main!' : 'not-has-[>svg:only-child]:w-auto not-has-[>svg:only-child]:min-w-control not-has-[>svg:only-child]:px-1'}`}>
    {trigger}
  </MenuTrigger>;
  // Rows that tick or open choices end in a slot; the others keep one so every row's keys end together.
  const trailing = items.some((item) => item.checked !== undefined || item.choices);
  return <Menu presentation="auto" onAction={onAction}>
    <Tooltip text={hint} shortcut={shortcut}>{button}</Tooltip>
    <MenuContent side={side} align={align} sideOffset={4} collisionPadding={12} className={popup}>
      {items.map((item) => {
        const danger = item.danger && !item.disabled;
        const row = `${rowClass} ${danger ? 'text-danger' : ''}`;
        const content = <>
            {(item.icon || items.some((other) => other.icon)) && <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center ${danger ? '' : 'text-subtle'}`}>{item.icon}</span>}
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{item.label}</span>
              {item.detail && <span className="text-xs text-subtle">{item.detail}</span>}
            </span>
            {item.shortcut && <Keycaps keys={item.shortcut} />}
        </>;
        return <Fragment key={item.value}>
          {item.separated && <MenuSeparator className="mx-1 my-1 h-(--ui-rule-width) border-0 bg-edge" />}
          {item.choices ? <ChoiceRow item={{ ...item, choices: item.choices }} />
            : item.checked === undefined
            ? <MenuItem value={item.value} disabled={item.disabled} className={row}>{content}{trailing && <span aria-hidden="true" className={iconColumn} />}</MenuItem>
            : <MenuCheckboxItem value={item.value} disabled={item.disabled} checked={item.checked} closeOnSelect
              onCheckedChange={() => onAction(item.value)} className={row}>
              {content}
              <Tick on={item.checked} />
            </MenuCheckboxItem>}
        </Fragment>;
      })}
    </MenuContent>
  </Menu>;
}
