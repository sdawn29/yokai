import type { ComponentProps, ReactNode } from 'react';
import { BaseButton } from '@yokai/ui';

/** A sidebar command, drawn like the navigation rows around it. */
export function SidebarAction({ icon, children, ...props }: Omit<ComponentProps<typeof BaseButton>, 'children'> & { icon: ReactNode; children: ReactNode }) {
  return <BaseButton type="button" {...props} className="section-link h-auto w-full justify-start text-left font-normal">
    <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{icon}</span>
    <span className="min-w-0 flex-1 truncate">{children}</span>
  </BaseButton>;
}

export function SidebarGroupHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="section-heading">
    <h2 className="ui-group-label min-w-0 truncate">{children}</h2>
    {action}
  </div>;
}
