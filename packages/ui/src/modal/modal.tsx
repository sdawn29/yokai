import type { ReactNode } from 'react';
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';

/** A titled, scrollable modal for workbench forms. */
export function Modal({ open, onOpenChange, title, initialFocus, dismissible = true, children }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  initialFocus?: string;
  dismissible?: boolean;
  children: ReactNode;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange} dismissible={dismissible} closeOnOutsidePress={false}>
    <DialogBackdrop className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px]" />
    <DialogContent initialFocus={initialFocus}
      className="ui-edge ui-squircle fixed inset-0 z-50 m-auto block h-fit max-h-[calc(100%-2rem)] w-[min(29rem,calc(100%-2rem))] overflow-auto rounded-overlay bg-panel p-4.5 text-ink shadow-2xl">
      <DialogTitle className="ui-section-title">{title}</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>;
}
