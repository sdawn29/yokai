import { Children } from 'react';
import type { ComponentProps, ReactNode } from 'react';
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

/**
 * Words beside an icon, in an element of their own. UI SDK makes a named button square when its only element is an icon,
 * and its style cannot see bare text.
 */
function labelled(children: ReactNode) {
  const parts = Children.toArray(children);
  const isText = (part: ReactNode) => typeof part === 'string' || typeof part === 'number';
  if (parts.every(isText) || !parts.some(isText)) return children;
  const runs: ReactNode[] = [];
  for (let at = 0; at < parts.length; at++) {
    if (!isText(parts[at])) { runs.push(parts[at]); continue; }
    const from = at;
    while (at + 1 < parts.length && isText(parts[at + 1])) at++;
    runs.push(<span key={`text-${from}`}>{parts.slice(from, at + 1)}</span>);
  }
  return runs;
}

/** Styled UI SDK button with native keyboard and disabled behavior. */
export function Button({ className, variant = 'ghost', children, ...props }: ButtonProps) {
  return <SdkButton {...props} className={[
    'ui-press inline-flex min-h-control min-w-control items-center justify-center gap-2 rounded-control text-ui font-medium disabled:cursor-not-allowed',
    variant === 'action' ? 'size-main shrink-0 p-0' : 'h-auto px-3 py-1',
    variants[variant], className,
  ].filter(Boolean).join(' ')}>{typeof children === 'function' ? children : labelled(children)}</SdkButton>;
}
