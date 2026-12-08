import type { ComponentProps } from 'react';
import { Button as SdkButton } from '@ui-sdk/react/button';

const variants = {
  ghost: 'border-transparent text-ink enabled:hover:bg-selected enabled:active:bg-raised',
  secondary: 'border-edge bg-raised text-ink enabled:hover:border-thread enabled:hover:bg-selected enabled:active:bg-panel',
  primary: 'border-thread bg-action text-ink enabled:hover:border-field-line enabled:hover:bg-action-hover enabled:active:bg-selected',
} as const;

export type ButtonProps = ComponentProps<typeof SdkButton> & {
  /** Visual emphasis for the action. */
  variant?: keyof typeof variants;
};

/** Styled UI SDK button with native keyboard and disabled behavior. */
export function Button({ className, variant = 'ghost', ...props }: ButtonProps) {
  return <SdkButton {...props} className={[
    'ui-control inline-flex min-h-8 min-w-8 items-center justify-center gap-2 rounded-lg border px-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60',
    variants[variant], className,
  ].filter(Boolean).join(' ')} />;
}
