import type { ReactNode } from 'react';
import { matchesSheet } from '@ui-sdk/core';
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';

/** The panel and the backdrop a dialog and a confirmation share. */
export const modalForm = 'ui-dialog-surface ui-dialog-motion fixed inset-0 z-50 m-auto block h-fit max-h-[calc(100%-2rem)] w-[min(29rem,calc(100%-2rem))] overflow-auto p-4';
export const modalBackdrop = 'ui-dialog-backdrop motion-safe:transition-opacity motion-safe:duration-200 motion-safe:data-ending-style:duration-120 motion-safe:ease-out data-starting-style:opacity-0 data-ending-style:opacity-0';

const layouts = {
  form: modalForm,
  expanded: 'fixed inset-[8%] z-50 m-0 flex h-auto max-h-none w-auto max-w-none flex-col gap-0 overflow-hidden rounded-overlay border border-solid border-edge bg-transparent p-0 text-ink shadow-overlay',
} as const;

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
  return <Dialog presentation={layout === 'form' ? 'auto' : 'dialog'} open={open} onOpenChange={onOpenChange} dismissible={dismissible} closeOnOutsidePress={layout === 'form' && matchesSheet()}>
    <DialogBackdrop className={modalBackdrop} />
    <DialogContent initialFocus={initialFocus} finalFocus={finalFocus}
      className={layouts[layout]}>
      <DialogTitle className={layout === 'form' ? 'ui-section-title' : 'sr-only'}>{title}</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>;
}
