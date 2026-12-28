import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@ui-sdk/react/alert-dialog';
import type { ReactNode } from 'react';
import { Button } from '../button/button';
import { modalBackdrop, modalForm } from './modal';

/** What agreeing does, read out with the question. For a `ConfirmDialog` whose words sit among other content. */
export const ConfirmDescription = AlertDialogDescription;

/** One question before something that is hard to undo. Focus starts on Cancel, and a press outside never answers. */
export function ConfirmDialog({ open, title, description, confirm, cancel = 'Cancel', danger = true, disabled, pending = false, long = false,
  finalFocus, onConfirm, onCancel, children }: {
  open: boolean;
  title: string;
  description?: ReactNode;
  /** The button that agrees, named for what it does. */
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** Agreeing has to wait, though leaving does not. */
  disabled?: boolean;
  /** The work has started, so neither answer can be given. */
  pending?: boolean;
  /** Keeps the answers in view while a long question scrolls under them. */
  long?: boolean;
  finalFocus?: string;
  /** The dialog stays open until `open` changes, so work can fail inside it. */
  onConfirm(): void;
  onCancel(): void;
  children?: ReactNode;
}) {
  return <AlertDialog open={open} dismissible={!pending} onOpenChange={(next) => { if (!next) onCancel(); }}>
    <AlertDialogBackdrop className={modalBackdrop} />
    <AlertDialogContent finalFocus={finalFocus} className={modalForm}>
      <AlertDialogTitle className="ui-section-title">{title}</AlertDialogTitle>
      {description && <ConfirmDescription className="mt-3 mb-0 text-ui text-muted wrap-anywhere">{description}</ConfirmDescription>}
      {children}
      <div className={`flex justify-end gap-2 ${long ? 'rule-t sticky -bottom-4 -mx-4 mt-4 -mb-4 bg-panel p-4' : 'mt-4'}`}>
        <AlertDialogClose render={<Button variant="secondary" disabled={pending}>{cancel}</Button>} />
        <Button variant={danger ? 'danger' : 'primary'} disabled={disabled || pending} onClick={onConfirm}>{confirm}</Button>
      </div>
    </AlertDialogContent>
  </AlertDialog>;
}
