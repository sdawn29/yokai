import type { ComponentProps } from 'react';
import { Button as SdkButton } from '@ui-sdk/react/button';

const variants = {
  ghost: 'bg-transparent text-ink enabled:hover:bg-selected enabled:active:bg-raised',
  secondary: 'bg-raised text-ink enabled:hover:bg-selected enabled:active:bg-panel',
  primary: 'bg-action text-ink enabled:hover:bg-action-hover enabled:active:bg-selected',
  contrast: 'bg-action text-ink enabled:hover:bg-action-hover enabled:active:bg-selected disabled:bg-raised/65 disabled:text-subtle disabled:opacity-100',
} as const;

export type ButtonProps = ComponentProps<typeof SdkButton> & {
  /** Visual emphasis for the action. */
  variant?: keyof typeof variants;
};

/** Styled UI SDK button with native keyboard and disabled behavior. */
export function Button({ className, variant = 'ghost', ...props }: ButtonProps) {
  return <SdkButton {...props} className={[
    'ui-control inline-flex min-h-control min-w-control items-center justify-center gap-1.5 border-0 text-[13px] leading-4 font-medium disabled:cursor-not-allowed disabled:opacity-60',
    variant === 'contrast' ? 'size-8 shrink-0 rounded-full p-0' : 'h-auto rounded-control px-2.5 py-1',
    variants[variant], className,
  ].filter(Boolean).join(' ')} />;
}
