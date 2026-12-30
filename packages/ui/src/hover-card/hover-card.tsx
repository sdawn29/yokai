import type { ReactNode } from 'react';
import { HoverCardContent as SdkHoverCardContent } from '@ui-sdk/react/hover-card';

export { HoverCard, HoverCardTrigger } from '@ui-sdk/react/hover-card';

export function HoverCardContent({ children, side = 'right' }: { children: ReactNode; side?: 'right' | 'left' | 'top' }) {
  return <SdkHoverCardContent side={side} align="start" sideOffset={side === 'top' ? 4 : 8} collisionPadding={12}
    className="ui-overlay-surface ui-popup-motion ui-edge z-[60] w-64 max-w-[min(calc(100vw-1.5rem),var(--available-width,100vw))] max-h-[min(20rem,var(--available-height,100vh))] overflow-auto overscroll-contain rounded-field p-0 shadow-overlay">
    {children}
  </SdkHoverCardContent>;
}
