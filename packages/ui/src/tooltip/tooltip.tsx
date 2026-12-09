import type { ComponentProps, ReactElement } from 'react';
import { Tooltip as SdkTooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';

export function Tooltip({ text, side = 'top', children }: {
  text: string;
  side?: ComponentProps<typeof TooltipContent>['side'];
  children: ReactElement;
}) {
  return <SdkTooltip>
    <TooltipTrigger render={children} />
    <TooltipContent side={side} sideOffset={6}
      className="ui-edge z-[60] max-w-64 wrap-anywhere rounded-control bg-panel px-2 py-1 text-xs leading-4 text-ink shadow-lg">
      {text}
    </TooltipContent>
  </SdkTooltip>;
}
