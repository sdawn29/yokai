import type { ReactNode } from 'react';
import { matchesSheet } from '@ui-sdk/core';
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';

/** The panel and the backdrop a dialog and a confirmation share. */
export const modalForm = 'ui-dialog-surface ui-dialog-motion fixed inset-0 z-50 m-auto block h-fit max-h-[calc(100%-2rem)] w-[min(29rem,calc(100%-2rem))] overflow-auto p-4';
export const modalBackdrop = 'ui-dialog-backdrop motion-safe:transition-opacity motion-safe:duration-200 motion-safe:data-ending-style:duration-120 motion-safe:ease-out data-starting-style:opacity-0 data-ending-style:opacity-0';

const layouts = {
  form: modalForm,
  /** A title over a body that scrolls between it and a footer, each with its own padding. */
  sections: 'ui-dialog-sections ui-dialog-surface ui-dialog-motion @container fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100%-2rem)] w-[min(36rem,calc(100%-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0',
  expanded: 'fixed inset-[8%] z-50 m-0 flex h-auto max-h-none w-auto max-w-none flex-col gap-0 overflow-hidden rounded-overlay border border-solid border-edge bg-transparent p-0 text-ink shadow-overlay',
} as const;

const titles = { form: 'ui-section-title', sections: 'ui-section-title p-4 @md:px-6 @md:pt-5', expanded: 'sr-only' } as const;

export function Modal({ open, onOpenChange, title, initialFocus, finalFocus, dismissible = true, layout = 'form', children }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  initialFocus?: string;
  finalFocus?: string;
  dismissible?: boolean;
  layout?: keyof typeof layouts;
  children: ReactNode;
}) {
  return <Dialog presentation={layout === 'expanded' ? 'dialog' : 'auto'} open={open} onOpenChange={onOpenChange} dismissible={dismissible} closeOnOutsidePress={layout !== 'expanded' && matchesSheet()}>
    <DialogBackdrop className={modalBackdrop} />
    <DialogContent initialFocus={initialFocus} finalFocus={finalFocus}
      className={layouts[layout]}>
      <DialogTitle className={titles[layout]}>{title}</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>;
}
