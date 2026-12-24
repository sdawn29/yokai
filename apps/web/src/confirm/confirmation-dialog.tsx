import { useState } from 'react';
import { Button, Modal } from '@yokai/ui';
import type { Confirmation } from '@yokai/workbench-contract';
import { TrustQuestion } from './trust-question';
import './confirm.css';

export function ConfirmationDialog({ answer, ...confirmation }: Confirmation & { answer(agreed: boolean): void }) {
  const { title, details, body, confirm, danger, reason } = confirmation;
  const [open, setOpen] = useState(true);
  const close = (agreed: boolean) => { setOpen(false); answer(agreed); };
  return <Modal title={title} open={open} initialFocus="#confirmation-cancel" onOpenChange={(next) => { if (!next) close(false); }}>
    {reason !== undefined ? <TrustQuestion {...confirmation} reason={reason} /> : <>
      {details.length > 0 && <ul aria-label="Details" className="ui-inset m-0 mt-3 max-h-40 list-none overflow-auto px-3 py-2 font-mono text-xs text-muted wrap-anywhere">
        {details.map((detail) => <li key={detail}>{detail}</li>)}
      </ul>}
      {body && <p className="mt-3 text-ui text-muted">{body}</p>}
    </>}
    {/* A long question scrolls under its buttons. */}
    <div className={`flex justify-end gap-2 ${reason !== undefined ? 'rule-t sticky -bottom-4 -mx-4 mt-4 -mb-4 bg-panel p-4' : 'mt-4'}`}>
      <Button id="confirmation-cancel" variant="secondary" onClick={() => close(false)}>{confirmation.cancel ?? 'Cancel'}</Button>
      <Button variant={danger ? 'danger' : 'primary'} onClick={() => close(true)}>{confirm}</Button>
    </div>
  </Modal>;
}
