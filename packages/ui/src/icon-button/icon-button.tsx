import type { ComponentProps, ReactNode } from 'react';
import { Button as SdkButton } from '@ui-sdk/react/button';
import { Tooltip } from '../tooltip/tooltip';

/** Shared with the menu triggers, which draw the same button. */
export const iconButtonClass = 'ui-press relative grid size-control shrink-0 place-items-center rounded-control border-0 p-0 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50';
export const quietIconButton = 'bg-transparent text-muted enabled:hover:bg-raised enabled:hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink data-open:bg-selected data-open:text-ink';

const dots = { info: 'bg-info', caution: 'bg-caution', danger: 'bg-danger' } as const;

/** A 28 px button that is only an icon (16 px). Its name is also its tooltip. */
export function IconButton({ label, hint = label, shortcut, side = 'top', danger = false, dot, className = '', children, ...props }: Omit<ComponentProps<typeof SdkButton>, 'aria-label' | 'title' | 'className' | 'children'> & {
  label: string;
  /** Says more than the name does, or what just happened. */
  hint?: string;
  /** The key that does the same, shown in the tooltip. */
  shortcut?: string;
  side?: ComponentProps<typeof Tooltip>['side'];
  danger?: boolean;
  /** Something behind the button wants attention. Say what in `label`. */
  dot?: keyof typeof dots;
  /** For placing the button, never for its look. */
  className?: string;
  children: ReactNode;
}) {
  return <Tooltip text={hint} shortcut={shortcut} side={side}>
    <SdkButton type="button" {...props} aria-label={label}
      className={`${iconButtonClass} ${danger ? 'bg-danger-soft text-danger enabled:hover:bg-danger/25' : quietIconButton} ${className}`}>
      {children}
      {dot && <span aria-hidden="true" className={`absolute end-1 top-1 size-1.5 rounded-full ui-round ${dots[dot]}`} />}
    </SdkButton>
  </Tooltip>;
}
