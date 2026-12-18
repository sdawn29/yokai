import type { ComponentProps } from 'react';
import { Button as SdkButton } from '@ui-sdk/react/button';

// Buttons are flat fills. A disabled button keeps its shape and fades, so it still reads as a button.
const disabled = 'disabled:opacity-50';

const variants = {
  ghost: `border-0 bg-transparent text-ink enabled:hover:bg-raised enabled:active:bg-selected ${disabled}`,
  secondary: `border-0 bg-raised text-ink enabled:hover:bg-selected ${disabled}`,
  primary: `border-0 bg-primary font-semibold text-on-primary enabled:hover:bg-primary-hover focus-visible:bg-primary-hover! ${disabled}`,
  danger: `border-0 bg-danger-soft font-semibold text-danger enabled:hover:bg-danger/25 focus-visible:bg-danger/25! ${disabled}`,
  action: 'border-0 bg-raised text-ink enabled:hover:bg-selected disabled:text-subtle',
} as const;

export type ButtonProps = ComponentProps<typeof SdkButton> & {
  /** Visual emphasis for the action. */
  variant?: keyof typeof variants;
};

/** Styled UI SDK button with native keyboard and disabled behavior. */
export function Button({ className, variant = 'ghost', ...props }: ButtonProps) {
  return <SdkButton {...props} className={[
    'ui-press inline-flex min-h-control min-w-control items-center justify-center gap-1.5 rounded-control text-ui font-medium disabled:cursor-not-allowed',
    variant === 'action' ? 'size-main shrink-0 p-0' : 'h-auto px-3 py-1',
    variants[variant], className,
  ].filter(Boolean).join(' ')} />;
}
