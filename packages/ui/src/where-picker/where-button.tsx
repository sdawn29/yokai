import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { matchesSheet } from '@ui-sdk/core';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { pickerPopup } from '../picker-parts';
import { pickerFocus } from '../sheet';
import { Tooltip } from '../tooltip/tooltip';

export interface WhereFace {
  icon: ReactNode;
  title: string;
  /** Quieter words after the title. `short` is what a narrow box shows; without it they are dropped there. */
  aside?: { text: string; short?: string };
  /** All of it in words, for assistive technology. */
  name: string;
}

/** A composer button that opens one or more lists upwards. `step` names the list that shows. */
export function WhereButton({ icon, title, aside, name, label, hint = label, step, onOpen, disabled, outlined, children }: WhereFace & {
  /** What the button chooses. */
  label: string;
  hint?: string;
  /** Unset while closed. */
  step?: string;
  onOpen(open: boolean): void;
  disabled?: boolean;
  /** A hairline, for a button that stands on its own rather than in a row of quiet ones. */
  outlined?: boolean;
  children(inputId: string): ReactNode;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const body = useRef<HTMLDivElement>(null);
  const previous = useRef<string>(undefined);
  // Moving between the lists keeps the keyboard in the one that shows. A phone's sheet leaves its keyboard down.
  useEffect(() => {
    const before = previous.current;
    previous.current = step;
    if (!step || !before || step === before) return;
    if (matchesSheet()) body.current?.focus();
    else document.getElementById(inputId)?.focus();
  }, [step, inputId]);

  return <Popover presentation="auto" open={Boolean(step)} onOpenChange={onOpen}>
    <Tooltip text={hint}><PopoverTrigger type="button" aria-label={`${label}: ${name}`} disabled={disabled}
      className={`ui-chip ui-press enabled:hover:bg-raised enabled:hover:text-ink data-open:bg-selected data-open:text-ink disabled:opacity-50 ${outlined ? 'border! border-solid! border-line! px-[calc(--spacing(4)-var(--ui-rule-width))]!' : ''}`}>
      <span aria-hidden="true" className="grid shrink-0 place-items-center">{icon}</span>
      <span className="min-w-0 max-w-40 truncate">{title}</span>
      {aside && <span className={`font-normal text-subtle ${aside.short ? 'shrink-0' : 'min-w-0 max-w-32 truncate @max-md:hidden'}`}>
        {aside.short && aside.short !== aside.text ? <><span className="@max-md:hidden">{aside.text}</span><span className="@md:hidden">{aside.short}</span></> : aside.text}
      </span>}
    </PopoverTrigger></Tooltip>
    <PopoverContent side="top" align="start" sideOffset={12} collisionPadding={12} initialFocus={pickerFocus('#' + inputId)} className={`${pickerPopup} w-88`}>
      <PopoverTitle className="sr-only">{label}</PopoverTitle>
      <div ref={body} tabIndex={-1} className="ui-focus-delegate min-h-0 overflow-y-auto">{step && children(inputId)}</div>
    </PopoverContent>
  </Popover>;
}
