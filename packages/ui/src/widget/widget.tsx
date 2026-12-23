import type { ComponentProps, ReactNode } from 'react';

/**
 * Something an agent made, as part of its reply: no edge, no fill, on the text's own edges. Its actions show while it
 * is pointed at or holds keyboard focus, and always on touch, without moving anything.
 */
export function Widget({ label, title, actions, footer, className = '', children, ...props }: Omit<ComponentProps<'section'>, 'title' | 'aria-label'> & {
  /** Names the widget as a region, with its title as a heading. Without it the widget is part of the text around it. */
  label?: string;
  /** A small line above. Without one the actions float over the corner, and the content carries its own accessible name. */
  title?: ReactNode;
  actions?: ReactNode;
  /** The answer buttons, primary first. */
  footer?: ReactNode;
  /** For placing the widget, never for its look. */
  className?: string;
}) {
  const Title = label ? 'h3' : 'span';
  const quiet = 'flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover/widget:opacity-100 group-has-[:focus-visible]/widget:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none';
  return <section {...props} aria-label={label} className={`group/widget relative min-w-0 text-xs ${className}`}>
    {title && <div className="flex min-h-control items-center gap-2">
      <Title className="min-w-0 font-semibold wrap-anywhere">{title}</Title>
      {actions && <span className={`ms-auto ${quiet}`}>{actions}</span>}
    </div>}
    {children}
    {!title && actions && <div className={`absolute end-1 top-1 z-1 rounded-control bg-canvas ${quiet}`}>{actions}</div>}
    {footer && <div className="flex flex-wrap items-center gap-2 pt-3">{footer}</div>}
  </section>;
}
