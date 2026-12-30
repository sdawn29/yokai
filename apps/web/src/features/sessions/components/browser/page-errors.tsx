import { useEffect, useState } from 'react';
import type { PageError, WorkspaceBrowserTab } from '@yokai/workbench-contract';
import { Button, CheckIcon, CircleXIcon, IconButton, MessageIcon, PlusIcon, Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@yokai/ui';
import { pageClient } from '../../../../platform/client';
import { errorCount, waitingErrors } from '../../data/error-attachments';
import { useSessionPreview } from '../../preview-state';

/** How many things went wrong in the page, and each of them to put in the message. */
export function PageErrors({ sessionId, slot, url, count, onAdd, onAddAll, onProblem }: {
  sessionId: string; slot: WorkspaceBrowserTab; url: string; count: number; onAdd(error: PageError): void; onAddAll(errors: PageError[]): void; onProblem(problem: unknown): void;
}) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<PageError[]>();
  useEffect(() => {
    if (!open) return;
    let ended = false;
    pageClient?.call('pageErrors', { sessionId, slot }).then((list) => { if (!ended) setErrors(list); }, (problem: unknown) => { if (!ended) { setOpen(false); onProblem(problem); } });
    return () => { ended = true; };
  // A new error while the list is open joins it.
  }, [open, count, sessionId, slot]);
  const waiting = useSessionPreview(({ attachments }) => waitingErrors(attachments[sessionId] ?? [], url)?.text);
  const shown = open ? errors : undefined;
  return <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) setErrors(undefined); }}>
    <PopoverTrigger render={<IconButton label={errorCount(count)} data-open={open || undefined} className="w-auto! px-1!">
      <span className="flex items-center gap-1 text-danger"><CircleXIcon size={16} /><span className="text-xs tabular-nums">{count}</span></span>
    </IconButton>} />
    <PopoverContent side="bottom" align="end" sideOffset={4} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-80 max-w-[calc(100vw-1.5rem)] gap-0! overflow-hidden rounded-overlay p-0! text-xs shadow-overlay">
      <div className="rule-b flex items-center gap-2 py-2 ps-3 pe-2">
        <PopoverTitle className="m-0 min-w-0 flex-1 text-ui font-semibold text-ink">{errorCount(shown?.length ?? count)}</PopoverTitle>
        <Button variant="secondary" disabled={!shown?.length} onClick={() => { setOpen(false); onAddAll(shown!); }}><MessageIcon size={16} />{(shown?.length ?? count) > 1 ? 'Add all to message' : 'Add to message'}</Button>
      </div>
      <ul role="list" aria-label="Page errors" tabIndex={0} className="ui-dividers m-0 max-h-64 list-none overflow-y-auto p-0">
        {shown?.map((error) => {
          const added = waiting?.includes(error.text);
          return <li key={`${error.kind} ${error.text}`} className="flex min-w-0 items-center gap-2 py-1 ps-3 pe-2">
          <span className="grid min-w-0 flex-1">
            <span className="line-clamp-3 text-ink wrap-anywhere">{error.title}</span>
            <span className="font-mono text-subtle wrap-anywhere">{[error.where, error.times > 1 && `${error.times} times`].filter(Boolean).join(' · ')}</span>
          </span>
          {/* Not disabled once added, which would lose the keyboard its place. */}
          <IconButton label={added ? 'Added to message' : 'Add this error to message'} aria-disabled={added || undefined} onClick={() => { if (!added) onAdd(error); }}>
            {added ? <CheckIcon size={16} /> : <PlusIcon size={16} />}</IconButton>
        </li>;
        })}
      </ul>
    </PopoverContent>
  </Popover>;
}
