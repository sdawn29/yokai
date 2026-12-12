import type { ComponentProps, ReactElement } from 'react';
import { Tooltip as SdkTooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';

export function Tooltip({ text, side = 'top', disabled = false, className = '', children }: {
  text: string;
  side?: ComponentProps<typeof TooltipContent>['side'];
  disabled?: boolean;
  className?: string;
  children: ReactElement;
}) {
  return <SdkTooltip disabled={disabled}>
    <TooltipTrigger render={children} />
    {!disabled && <TooltipContent side={side} sideOffset={6}
      className={`ui-overlay-surface ui-popup-motion z-[60] max-w-64 wrap-anywhere rounded-control px-2 py-1 text-xs leading-4 shadow-overlay ${className}`}>
      {text}
    </TooltipContent>}
  </SdkTooltip>;
}
