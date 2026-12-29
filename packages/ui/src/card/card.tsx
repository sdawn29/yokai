import type { ComponentProps, ReactNode } from 'react';

/**
 * Something to answer or act on, apart from the text around it: a 36 px header, sections split by rules (`rule-t`), and a footer.
 * Its sections are never boxes of their own.
 */
export function Card({ label, icon, title, meta, actions, footer, dock = false, inset = false, className = '', children, ...props }: Omit<ComponentProps<'section'>, 'title' | 'aria-label'> & {
  /** Names the card as a region, with its title as a heading. Without it the card is part of the text around it. */
  label?: string;
  icon?: ReactNode;
  title: ReactNode;
  /** Quiet words after the title, cut short when there is no room. */
  meta?: ReactNode;
  /** Icon buttons, or one small button, at the end of the header. */
  actions?: ReactNode;
  /** The answer buttons, at the end of the card. */
  footer?: ReactNode;
  /** Takes the place of the message box, so it has its corners, its fill, its 28 px icon column and no rules. */
  dock?: boolean;
  /** The darker surface, for a result inside a reply. */
  inset?: boolean;
  /** For placing the card, never for its look. */
  className?: string;
}) {
  const Title = label ? 'h3' : 'span';
  if (dock) return <section {...props} aria-label={label} data-dock=""
    className={`group/card ui-squircle flex min-w-0 flex-col overflow-hidden rounded-surface bg-raised p-2 text-xs ${className}`}>
    <div className="flex min-h-control shrink-0 items-center gap-1">
      <span className="card-icon grid w-control shrink-0 place-items-center">{icon}</span>
      <div className="card-title flex min-w-0 flex-1 items-baseline gap-2">
        <Title className="m-0 min-w-0 text-chat font-semibold wrap-anywhere">{title}</Title>
        {meta && <span className="min-w-0 flex-1 basis-0 truncate text-subtle">{meta}</span>}
      </div>
      {actions && <span className="flex shrink-0 items-center gap-1">{actions}</span>}
    </div>
    {children}
    {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-1 pt-2">{footer}</div>}
  </section>;
  return <section {...props} aria-label={label}
    className={`group/card ui-squircle flex min-w-0 flex-col overflow-hidden border border-solid text-xs border-line ${inset ? 'bg-inset' : 'bg-sidebar'} rounded-field ${className}`}>
    <div className="flex min-h-9 shrink-0 items-center gap-2 py-1 ps-3 pe-2">
      {icon}
      <Title className="min-w-0 text-xs font-semibold wrap-anywhere">{title}</Title>
      {meta && <span className="min-w-0 flex-1 basis-0 truncate text-subtle">{meta}</span>}
      {actions && <span className="ms-auto flex shrink-0 items-center gap-1">{actions}</span>}
    </div>
    {children}
    {footer && <div className="rule-t flex shrink-0 flex-wrap items-center justify-end gap-2 p-2">{footer}</div>}
  </section>;
}
