import type { ReactNode } from 'react';

/** The turning ring. Inside a button or beside the words that say what is awaited. */
export function Spinner() {
  return <span aria-hidden="true" className="ui-spinner" />;
}

/**
 * A wait, in the size of what is missing: `area` holds the place of a pane or a group with bars, `line` a control or
 * a list. Pass `mark` only for a whole page: the Yokai face speaks for the app itself.
 */
export function Loading({ children, size = 'area', mark, className = '' }: {
  children: string;
  size?: 'area' | 'line';
  mark?: ReactNode;
  className?: string;
}) {
  if (mark) return <div role="status" className={`m-auto grid justify-items-center gap-4 p-8 text-center text-ui text-muted ${className}`}>{mark}{children}</div>;
  if (size === 'line') return <p role="status" className={`flex min-w-0 items-center gap-2 text-xs text-muted ${className}`}><Spinner />{children}</p>;
  return <div role="status" className={`grid w-full content-start gap-3 text-ui text-muted ${className}`}>
    <span>{children}</span>
    <span aria-hidden="true" className="ui-skeleton" /><span aria-hidden="true" className="ui-skeleton w-4/5" /><span aria-hidden="true" className="ui-skeleton w-3/5" />
  </div>;
}
