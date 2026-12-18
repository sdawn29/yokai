import { BranchIcon, Button, ComposeIcon, CopyButton, RetryIcon, Tooltip } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';

const action = 'size-control min-h-control! min-w-control! shrink-0 justify-center rounded-control p-0! text-subtle hover:bg-raised hover:text-ink';
const copy = (text: string) => workbenchClient.agents.copyReplyCode(text);
// Faded rather than removed, so nothing moves and the buttons stay in the tab order. Touch has no hover.
const reveal = 'flex items-center gap-0.5 opacity-0 transition-opacity motion-reduce:transition-none group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100 pointer-coarse:opacity-100';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dated = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

// The day is left off for a message from today.
function SentAt({ at }: { at: number }) {
  const date = new Date(at);
  const format = date.toDateString() === new Date().toDateString() ? clock : dated;
  return <time dateTime={date.toISOString()} title={full.format(date)} className="px-1 text-xs tabular-nums text-subtle">
    {format.format(date)}
  </time>;
}

// Each row is pulled out by the space around its end glyph, so the icon sits on the text edge.
export function PromptActions({ prompt, sentAt, onEdit }: { prompt: string; sentAt?: number; onEdit(): void }) {
  return <div className={`mt-1 -me-[5px] ${reveal}`}>
    {sentAt !== undefined && <SentAt at={sentAt} />}
    <CopyButton label="Copy message" onCopy={() => copy(prompt)} />
    <Button type="button" aria-label="Edit and resend" title="Edit and resend" className={action} onClick={onEdit}>
      <ComposeIcon size={14} />
    </Button>
  </div>;
}

export function ReplyActions({ response, sentAt, onRetry, onFork, forking }: {
  response: string; sentAt?: number; onRetry?(): void; onFork?(): void; forking?: boolean;
}) {
  if (!response && !onRetry && !onFork && sentAt === undefined) return null;
  return <div className={`-ms-[5px] ${reveal}${forking ? ' opacity-100' : ''}`}>
    {response && <CopyButton label="Copy reply" onCopy={() => copy(response)} />}
    {onFork && <Tooltip text="Fork conversation from here">
      <Button type="button" aria-label="Fork conversation" className={action} disabled={forking} onClick={onFork}>
        <BranchIcon size={14} />
      </Button>
    </Tooltip>}
    {forking && <span role="status" className="text-xs text-muted">Forking</span>}
    {onRetry && <Button type="button" aria-label="Retry" title="Retry" className={action} onClick={onRetry}>
      <RetryIcon size={14} />
    </Button>}
    {sentAt !== undefined && <SentAt at={sentAt} />}
  </div>;
}
