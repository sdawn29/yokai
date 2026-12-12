import type { ReactNode } from 'react';
import { HoverCardContent as SdkHoverCardContent } from '@ui-sdk/react/hover-card';

export { HoverCard, HoverCardTrigger } from '@ui-sdk/react/hover-card';

export function HoverCardContent({ children }: { children: ReactNode }) {
  return <SdkHoverCardContent side="right" align="start" sideOffset={8} collisionPadding={12}
    className="ui-overlay-surface ui-popup-motion z-[60] w-64 max-w-[min(calc(100vw-1.5rem),var(--available-width,100vw))] max-h-[min(20rem,var(--available-height,100vh))] overflow-auto overscroll-contain rounded-surface p-0 shadow-overlay">
    {children}
  </SdkHoverCardContent>;
}
