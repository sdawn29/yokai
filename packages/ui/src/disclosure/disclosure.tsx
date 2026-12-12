import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import type { ReactNode } from 'react';
import { ChevronDownIcon } from '../icons';

/** One section of extra detail, closed until asked for. */
export function Disclosure({ summary, className, triggerClassName, children }: {
  summary: ReactNode;
  className?: string;
  triggerClassName?: string;
  children: ReactNode;
}) {
  return <Collapsible className={className}>
    <CollapsibleTrigger type="button" className={['group ui-control ui-focus-inside flex h-auto min-h-control w-full min-w-0 items-center justify-start gap-2 rounded-control border-0 bg-transparent px-2 py-1 text-start hover:bg-raised', triggerClassName].filter(Boolean).join(' ')}>
      {summary}
      <ChevronDownIcon size={14} className="ms-auto shrink-0 text-muted group-aria-expanded:rotate-180 motion-safe:transition-transform" />
    </CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}
