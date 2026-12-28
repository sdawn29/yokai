import type { ComponentProps, ReactElement } from 'react';
import { Keycaps } from '../keycaps/keycaps';
import { Tooltip as SdkTooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';

export function Tooltip({ text, shortcut, side = 'top', disabled = false, className = '', children }: {
  text: string;
  /** The key that does the same, shown after the text. */
  shortcut?: string;
  side?: ComponentProps<typeof TooltipContent>['side'];
  disabled?: boolean;
  className?: string;
  children: ReactElement;
}) {
  return <SdkTooltip disabled={disabled}>
    <TooltipTrigger render={children} />
    {!disabled && <TooltipContent side={side} sideOffset={6}
      className={`ui-overlay-surface ui-popup-motion ui-edge z-[60] max-w-64 wrap-anywhere rounded-control px-2 py-1 text-xs shadow-overlay ${className}`}>
      {text}
      {shortcut && <Keycaps keys={shortcut} className="ms-2 align-middle" />}
    </TooltipContent>}
  </SdkTooltip>;
}

/** A trigger with its tooltip, or the trigger alone when there is nothing to add. */
export function Hinted({ hint, side, children }: { hint?: { text: string; shortcut?: string }; side?: ComponentProps<typeof TooltipContent>['side']; children: ReactElement }) {
  return hint?.shortcut ? <Tooltip text={hint.text} shortcut={hint.shortcut} side={side}>{children}</Tooltip> : children;
}
