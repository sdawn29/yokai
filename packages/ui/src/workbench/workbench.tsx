import type { ReactNode } from 'react';

export function PageHeading({ title, id, description, icon, actions, metadata }: {
  title: string;
  id?: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  metadata?: ReactNode;
}) {
  return <header className="grid gap-2.5">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {icon && <span className="ui-emblem" aria-hidden="true">{icon}</span>}
        <div className="min-w-0">
          <h2 id={id} className="ui-page-title wrap-break-word">{title}</h2>
          {description && <p className="mt-0.5 wrap-break-word text-[13px] leading-5 text-muted">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
    {metadata && <div className="flex flex-wrap items-center gap-1.5">{metadata}</div>}
  </header>;
}

export function EmptyState({ title, description, icon, action, heading = 'h2' }: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  heading?: 'h2' | 'h3';
}) {
  const Heading = heading;
  return <section className="ui-surface flex flex-wrap items-center gap-2.5 p-3.5">
    {icon && <span className="ui-emblem" aria-hidden="true">{icon}</span>}
    <div className="min-w-0 flex-1 basis-40">
      <Heading className="text-sm font-semibold">{title}</Heading>
      {description && <p className="mt-0.5 text-[13px] leading-5 text-muted">{description}</p>}
    </div>
    {action}
  </section>;
}

export function StatusLabel({ children, indicator }: {
  children: ReactNode;
  indicator?: 'on' | 'off' | 'attention';
}) {
  return <span className="ui-status">
    {indicator && <span aria-hidden="true" data-indicator={indicator} className="ui-status-dot" />}
    {children}
  </span>;
}
