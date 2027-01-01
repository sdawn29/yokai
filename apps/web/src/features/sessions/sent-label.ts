const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const year = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** How long ago `time` was, in seconds since the epoch. */
export function age(time: number, now = Date.now()) {
  const seconds = Math.max(0, now / 1000 - time);
  if (seconds < 60) return 'now';
  const [amount, unit] = seconds < 3600 ? [seconds / 60, 'min'] : seconds < 86400 ? [seconds / 3600, 'h']
    : seconds < 604800 ? [seconds / 86400, 'd'] : [seconds / 604800, 'w'];
  return `${Math.floor(amount)} ${unit} ago`;
}

/** When a message was sent, as its age or by the clock. The clock names the day once it is not today. */
export function sentLabel(at: number, now: number, format: 'age' | 'clock') {
  if (format === 'age') return age(at / 1000, now);
  const [date, today] = [new Date(at), new Date(now)];
  if (date.toDateString() === today.toDateString()) return time.format(date);
  return `${(date.getFullYear() === today.getFullYear() ? day : year).format(date)}, ${time.format(date)}`;
}
