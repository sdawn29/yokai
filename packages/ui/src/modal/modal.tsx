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
    <DialogBackdrop className="ui-dialog-backdrop" />
    <DialogContent initialFocus={initialFocus}
      className="ui-dialog-surface fixed inset-0 z-50 m-auto block h-fit max-h-[calc(100%-2rem)] w-[min(29rem,calc(100%-2rem))] overflow-auto p-4.5">
      <DialogTitle className="ui-section-title">{title}</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>;
}
