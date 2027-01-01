import type { ReactNode } from 'react';
import { ComposeIcon, CopyButton, RetryIcon, IconButton, ForkIcon } from '@yokai/ui';
import { useNow } from '../use-now';
import { usePreferences } from '../../../app/preferences';
import { sentLabel } from '../sent-label';
import { workbenchClient } from '../../../platform/client';

const copy = (text: string) => workbenchClient.agents.copyReplyCode(text);
// Faded rather than removed, so nothing moves and the buttons stay in the tab order. Touch has no hover.
const row = 'flex shrink-0 items-center gap-1';
export const reveal = 'opacity-0 transition-opacity motion-reduce:transition-none group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100 pointer-coarse:opacity-100';

const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

export function SentAt({ at }: { at: number }) {
  const now = useNow();
  const { timeFormat } = usePreferences();
  const date = new Date(at);
  return <time dateTime={date.toISOString()} title={full.format(date)} className="px-1 text-caption whitespace-nowrap tabular-nums text-subtle">
    {sentLabel(at, now, timeFormat)}
  </time>;
}

/** Under the bubble, in the space before the reply. Its last icon ends where the bubble does. */
export function PromptActions({ prompt, sentAt, onEdit }: { prompt: string; sentAt?: number; onEdit(): void }) {
  const always = usePreferences().messageTimes === 'always';
  const buttons = <>
    <IconButton label="Edit and resend" onClick={onEdit}><ComposeIcon size={16} /></IconButton>
    <CopyButton label="Copy message" onCopy={() => copy(prompt)} />
  </>;
  const time = sentAt !== undefined && <SentAt at={sentAt} />;
  // In sight, the time ends where the bubble does, and the buttons come before it.
  return <div className={`-me-1.5 -mb-4 mt-1 ${row} ${always ? '' : reveal}`}>
    {always ? <><span className={`${row} ${reveal}`}>{buttons}</span>{time}</> : <>{time}{buttons}</>}
  </div>;
}

/** On a line of its own under the reply's work, which keeps its height while unseen. */
export function ReplyActions({ response, sentAt, onRetry, onFork, forking, latest, children }: {
  /** The newest reply keeps its actions in sight. */
  latest?: boolean; children?: ReactNode; response: string; sentAt?: number; onRetry?(): void; onFork?(): void; forking?: boolean;
}) {
  const always = usePreferences().messageTimes === 'always';
  if (!response && !onRetry && !onFork && sentAt === undefined) return null;
  // Pulled out by the space around its first glyph, so the icon sits on the text edge.
  const time = sentAt !== undefined && <SentAt at={sentAt} />;
  return <div className={`relative -ms-1.5 min-h-control ${row}`}>
    {always && time}
    <div className={`${row} ${forking || latest ? '' : reveal}`}>
      {response && <CopyButton label="Copy reply" onCopy={() => copy(response)} />}
      {onFork && <IconButton label="Fork conversation" hint="Fork conversation from here" disabled={forking} onClick={onFork}><ForkIcon size={16} /></IconButton>}
      {forking && <span role="status" className="text-xs text-muted">Forking</span>}
      {onRetry && <IconButton label="Retry" onClick={onRetry}><RetryIcon size={16} /></IconButton>}
      {!always && time}
    </div>
    {children}
  </div>;
}
