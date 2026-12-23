import type { ReactNode } from 'react';
import { ComposeIcon, CopyButton, RetryIcon, IconButton, ForkIcon } from '@yokai/ui';
import { formatDuration } from './live-status';
import { workbenchClient } from '../../../platform/client';

const copy = (text: string) => workbenchClient.agents.copyReplyCode(text);
// Faded rather than removed, so nothing moves and the buttons stay in the tab order. Touch has no hover.
const row = 'flex shrink-0 items-center gap-1';
const reveal = 'opacity-0 transition-opacity motion-reduce:transition-none group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100 pointer-coarse:opacity-100';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dated = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

// The day is left off for a message from today.
function SentAt({ at }: { at: number }) {
  const date = new Date(at);
  const format = date.toDateString() === new Date().toDateString() ? clock : dated;
  return <time dateTime={date.toISOString()} title={full.format(date)} className="px-1 text-caption whitespace-nowrap tabular-nums text-subtle">
    {format.format(date)}
  </time>;
}

/** Beside the bubble, so an unseen row takes no height. */
export function PromptActions({ prompt, sentAt, onEdit }: { prompt: string; sentAt?: number; onEdit(): void }) {
  return <div className={`${row} ${reveal}`}>
    {sentAt !== undefined && <span className="max-md:hidden"><SentAt at={sentAt} /></span>}
    <IconButton label="Edit and resend" onClick={onEdit}><ComposeIcon size={16} /></IconButton>
    <CopyButton label="Copy message" onCopy={() => copy(prompt)} />
  </div>;
}

/** Always there, on a line of its own under the reply's work. */
export function ReplyActions({ response, sentAt, tookMs, onRetry, onFork, forking, children }: {
  children?: ReactNode; response: string; sentAt?: number; tookMs?: number; onRetry?(): void; onFork?(): void; forking?: boolean;
}) {
  if (!response && !onRetry && !onFork && sentAt === undefined) return null;
  // Pulled out by the space around its first glyph, so the icon sits on the text edge.
  return <div className={`-ms-1.5 ${row}`}>
    {response && <CopyButton label="Copy reply" onCopy={() => copy(response)} />}
    {onFork && <IconButton label="Fork conversation" hint="Fork conversation from here" disabled={forking} onClick={onFork}><ForkIcon size={16} /></IconButton>}
    {forking && <span role="status" className="text-xs text-muted">Forking</span>}
    {onRetry && <IconButton label="Retry" onClick={onRetry}><RetryIcon size={16} /></IconButton>}
    {sentAt !== undefined && <SentAt at={sentAt} />}
    {tookMs !== undefined && tookMs >= 1000 && <span className="px-1 text-caption whitespace-nowrap tabular-nums text-subtle"><span className="sr-only">Took </span>{formatDuration(tookMs)}</span>}
    {children}
  </div>;
}
