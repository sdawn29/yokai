import type { ReactNode } from 'react';
import { ComposeIcon, CopyButton, RetryIcon, IconButton, ForkIcon } from '@yokai/ui';
import { useNow } from '../use-now';
import { age } from './git/use-git';
import { workbenchClient } from '../../../platform/client';

const copy = (text: string) => workbenchClient.agents.copyReplyCode(text);
// Faded rather than removed, so nothing moves and the buttons stay in the tab order. Touch has no hover.
const row = 'flex shrink-0 items-center gap-1';
const reveal = 'opacity-0 transition-opacity motion-reduce:transition-none group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100 pointer-coarse:opacity-100';

const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

function SentAt({ at }: { at: number }) {
  const now = useNow();
  const date = new Date(at);
  return <time dateTime={date.toISOString()} title={full.format(date)} className="px-1 text-caption whitespace-nowrap tabular-nums text-subtle">
    {age(at / 1000, now)}
  </time>;
}

/** Under the bubble, in the space before the reply. Its last icon ends where the bubble does. */
export function PromptActions({ prompt, sentAt, onEdit }: { prompt: string; sentAt?: number; onEdit(): void }) {
  return <div className={`-me-1.5 -mb-4 mt-1 ${row} ${reveal}`}>
    {sentAt !== undefined && <SentAt at={sentAt} />}
    <IconButton label="Edit and resend" onClick={onEdit}><ComposeIcon size={16} /></IconButton>
    <CopyButton label="Copy message" onCopy={() => copy(prompt)} />
  </div>;
}

/** On a line of its own under the reply's work, which keeps its height while unseen. */
export function ReplyActions({ response, sentAt, onRetry, onFork, forking, children }: {
  children?: ReactNode; response: string; sentAt?: number; onRetry?(): void; onFork?(): void; forking?: boolean;
}) {
  if (!response && !onRetry && !onFork && sentAt === undefined) return null;
  // Pulled out by the space around its first glyph, so the icon sits on the text edge.
  return <div className={`relative -ms-1.5 min-h-control ${row}`}>
    <div className={`${row} ${forking ? '' : reveal}`}>
      {response && <CopyButton label="Copy reply" onCopy={() => copy(response)} />}
      {onFork && <IconButton label="Fork conversation" hint="Fork conversation from here" disabled={forking} onClick={onFork}><ForkIcon size={16} /></IconButton>}
      {forking && <span role="status" className="text-xs text-muted">Forking</span>}
      {onRetry && <IconButton label="Retry" onClick={onRetry}><RetryIcon size={16} /></IconButton>}
      {sentAt !== undefined && <SentAt at={sentAt} />}
    </div>
    {/* Stands where the unseen icons are, and gives way to them. */}
    <span className="absolute start-1.5 transition-opacity group-hover/message:opacity-0 group-has-[:focus-visible]/message:opacity-0 pointer-coarse:hidden">{children}</span>
  </div>;
}
