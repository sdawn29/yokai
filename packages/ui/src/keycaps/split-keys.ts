/** A shortcut as it reads, `⇧⌘K` or `Ctrl+Shift+K`, split into one key per cap. */
export function splitKeys(text: string): string[] {
  if (text.length > 1 && text.includes('+')) return text.split(/\+(?!$)/);
  const marks = /^[⌃⌥⇧⌘]+/.exec(text)?.[0] ?? '';
  return [...marks, ...(text.length > marks.length ? [text.slice(marks.length)] : [])];
}
