import { useState } from 'react';
import { attachmentLimits } from '@yokai/workbench-contract';
import { Button, Modal, TextareaField } from '@yokai/ui';

/** What an attachment says, to read and to take things out of before it is sent. */
export function AttachmentTextDialog({ name, text, onClose, onSave }: { name: string; text: string; onClose(): void; onSave(text: string): void }) {
  const [draft, setDraft] = useState(text);
  return <Modal open title={name} onOpenChange={(open) => { if (!open) onClose(); }}>
    <form className="mt-3 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) onSave(draft); }}>
      {/* A character is at most four bytes. */}
      <TextareaField autoFocus label="Sent with your message" rows={12} spellCheck={false} maxLength={attachmentLimits.text / 4} value={draft} className="font-mono! text-xs!"
        onChange={(event) => setDraft(event.currentTarget.value)} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!draft.trim()}>Save</Button>
      </div>
    </form>
  </Modal>;
}
