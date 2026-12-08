import type { ReactNode } from 'react';
import { ArrowUpIcon, Button, Textarea } from '@yokai/ui';

export function SessionComposer({ draft, onDraft, onSend, disabled, limit, placeholder, footer, activeControl }: {
  draft: string;
  onDraft(value: string): void;
  onSend(): void;
  disabled?: boolean;
  limit: number;
  placeholder: string;
  footer: ReactNode;
  activeControl?: ReactNode;
}) {
  const canSend = !disabled && Boolean(draft.trim());
  return <div className="mx-auto w-full max-w-2xl shrink-0 px-5 pt-2 pb-5 md:px-8">
    <section aria-label="Message composer" className="ui-surface ui-input-shell rounded-2xl border-edge p-2">
      <form onSubmit={(event) => { event.preventDefault(); if (canSend) onSend(); }}>
        <Textarea surface="embedded" aria-label="Message" placeholder={placeholder}
          rows={2} maxLength={limit} value={draft} onValueChange={onDraft}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }} className="max-h-32 min-h-12 px-2 [field-sizing:content]" />
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
          {footer}
          {activeControl ?? <Button type="submit" aria-label="Send message" variant="primary" disabled={!canSend} className="ml-auto px-1">
            <ArrowUpIcon size={16} aria-hidden="true" />
          </Button>}
        </div>
      </form>
    </section>
  </div>;
}
