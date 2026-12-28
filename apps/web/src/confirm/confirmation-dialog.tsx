import { useState } from 'react';
import { ConfirmDialog, ConfirmDescription } from '@yokai/ui';
import type { Confirmation } from '@yokai/workbench-contract';
import { TrustQuestion } from './trust-question';
import './confirm.css';

export function ConfirmationDialog({ answer, ...confirmation }: Confirmation & { answer(agreed: boolean): void }) {
  const { title, details, body, confirm, cancel, danger = false, reason } = confirmation;
  const [open, setOpen] = useState(true);
  const close = (agreed: boolean) => { setOpen(false); answer(agreed); };
  const trust = reason !== undefined;
  return <ConfirmDialog title={title} open={open} confirm={confirm} cancel={cancel} danger={danger} long={trust}
    onCancel={() => close(false)} onConfirm={() => close(true)}>
    {trust ? <TrustQuestion {...confirmation} reason={reason} /> : <>
      {details.length > 0 && <ul aria-label="Details" className="ui-inset m-0 mt-3 max-h-40 list-none overflow-auto px-3 py-2 font-mono text-xs text-muted wrap-anywhere">
        {details.map((detail) => <li key={detail}>{detail}</li>)}
      </ul>}
      {body && <ConfirmDescription className="mt-3 mb-0 text-ui text-muted">{body}</ConfirmDescription>}
    </>}
  </ConfirmDialog>;
}
