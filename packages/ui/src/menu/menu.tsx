import { Fragment, type ReactNode } from 'react';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu';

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
}

/** A short list of actions behind an icon button. */
export function ActionMenu({ label, trigger, triggerId, items, onAction }: {
  label: string;
  trigger: ReactNode;
  triggerId?: string;
  items: readonly ActionMenuItem[];
  onAction(value: string): void;
}) {
  return <Menu onAction={onAction}>
    <MenuTrigger id={triggerId} type="button" aria-label={label}
      className="ui-press inline-flex h-control min-w-control items-center justify-center rounded-control border-0 bg-transparent px-1.5 text-muted hover:bg-raised hover:text-ink data-open:bg-selected data-open:text-ink">
      {trigger}
    </MenuTrigger>
    <MenuContent side="bottom" align="end" sideOffset={4} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 min-w-52 max-w-72 rounded-surface p-1 shadow-overlay">
      {items.map((item) => {
        const danger = item.danger && !item.disabled;
        return <Fragment key={item.value}>
          {item.separated && <MenuSeparator className="mx-1.5 my-1 h-(--ui-rule-width) border-0 bg-edge" />}
          <MenuItem value={item.value} disabled={item.disabled}
            className={`flex min-h-control cursor-pointer items-center gap-2.5 rounded-control px-2.5 py-1 text-ui data-highlighted:bg-selected data-disabled:cursor-default data-disabled:text-subtle ${danger ? 'text-danger' : ''}`}>
            {item.icon && <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center ${danger ? '' : 'text-subtle'}`}>{item.icon}</span>}
            <span className="flex min-w-0 flex-col">
              <span>{item.label}</span>
              {item.detail && <span className="text-xs text-subtle">{item.detail}</span>}
            </span>
            {item.shortcut && <kbd aria-hidden="true" className="ms-auto border-0 bg-transparent p-0 ps-4 font-sans text-caption text-subtle">{item.shortcut}</kbd>}
          </MenuItem>
        </Fragment>;
      })}
    </MenuContent>
  </Menu>;
}
