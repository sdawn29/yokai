const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const minute = 60_000, hour = 60 * minute, day = 24 * hour;

function ago(at: number, now: number) {
  const since = now - at;
  if (since < minute) return 'just now';
  if (since < hour) return relative.format(-Math.floor(since / minute), 'minute');
  if (since < day) return relative.format(-Math.floor(since / hour), 'hour');
  return relative.format(-Math.floor(since / day), 'day');
}

export const pairedText = ({ approvedAt, lastUsedAt }: { approvedAt: number; lastUsedAt: number }, now = Date.now()) =>
  `Paired ${ago(approvedAt, now)} · Used ${ago(lastUsedAt, now)}`;

export function timeLeft(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s left`;
}
