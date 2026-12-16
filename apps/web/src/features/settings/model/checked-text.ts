const relative = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

export function checkedText(checkedAt: number | undefined) {
  if (checkedAt === undefined) return 'Not checked for updates yet.';
  const minutes = Math.floor((Date.now() - checkedAt) / 60_000);
  if (minutes < 1) return 'Checked just now.';
  return `Checked ${minutes < 60 ? relative.format(-minutes, 'minute') : relative.format(-Math.floor(minutes / 60), 'hour')}.`;
}
