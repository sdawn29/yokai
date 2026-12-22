import type { ReactNode } from 'react';
import { CircleCheckIcon, CircleDashedIcon, CircleIcon, CircleXIcon, TriangleAlertIcon } from '../icons';

/** The one title of a page, with a single line of facts and the page actions. */
export function PageHeading({ title, id, description, actions, metadata }: {
  title: string;
  id?: string;
  description?: string;
  actions?: ReactNode;
  metadata?: ReactNode;
}) {
  return <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
    <div className="grid min-w-0 flex-1 basis-48 gap-1">
      <h1 id={id} className="ui-page-title wrap-break-word">{title}</h1>
      {description && <p className="wrap-break-word text-xs text-muted">{description}</p>}
      {metadata && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">{metadata}</div>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}

/** A labelled group of related settings, facts or rows. */
export function PageGroup({ label, id, action, children }: { label: string; id: string; action?: ReactNode; children: ReactNode }) {
  return <section className="grid min-w-0 gap-2" aria-labelledby={id}>
    <div className="flex min-h-5 items-center justify-between gap-2">
      <h2 id={id} className="ui-group-label">{label}</h2>
      {action}
    </div>
    {children}
  </section>;
}

/**
 * Explains why an area is empty and offers one recovery action, in the middle of that area.
 * Titles take no final period. A sidebar or menu says the same in one line of text instead.
 */
export function EmptyState({ title, description, icon, mark, action, heading = 'h2' }: {
  title: string;
  description?: string;
  icon?: ReactNode;
  /** The Yokai face, for a whole page that cannot be shown. Replaces the icon. */
  mark?: ReactNode;
  action?: ReactNode;
  heading?: 'h1' | 'h2' | 'h3';
}) {
  const Heading = heading;
  return <section className={`m-auto flex w-full max-w-md min-w-0 flex-col items-center text-center ${mark ? 'gap-4 p-8' : 'gap-3 px-4 py-6'}`}>
    {mark ?? (icon && <span className="ui-emblem" aria-hidden="true">{icon}</span>)}
    <div className="grid min-w-0 gap-1">
      <Heading className={mark ? 'ui-page-title' : 'text-sm font-semibold'}>{title}</Heading>
      {description && <p className="text-ui text-muted wrap-anywhere">{description}</p>}
    </div>
    {action}
  </section>;
}

const statusIcons = { on: CircleCheckIcon, off: CircleIcon, running: CircleDashedIcon, attention: TriangleAlertIcon, failed: CircleXIcon } as const;

/**
 * A state shown as a shape and words, in the tone that matches it.
 * Set `tint` in lists, headers and page metadata; leave it off in dense rows such as tool calls.
 */
export function StatusLabel({ children, indicator, tint = false }: {
  children: ReactNode;
  indicator?: keyof typeof statusIcons;
  tint?: boolean;
}) {
  const Icon = indicator && statusIcons[indicator];
  return <span className="ui-status" data-indicator={indicator} data-tint={tint || undefined}>
    {Icon && <Icon size={12} className="shrink-0" />}
    <span>{children}</span>
  </span>;
}
