/** The workspace file a link names, with its line, or nothing for a link to somewhere else. */
export function fileTarget(href: string): { path: string; line?: number } | undefined {
  if (href.startsWith('#') || href.startsWith('//')) return undefined;
  const address = href.replace(/^file:\/\//, '');
  // A scheme such as `mailto:`; a single letter is a Windows drive.
  if (/^[a-z][a-z0-9+.-]+:/i.test(address)) return undefined;
  const match = /^(.*?)(?:#L(\d+)(?:-L?\d+)?|:(\d+)(?::\d+)?)?$/.exec(address);
  if (!match?.[1]) return undefined;
  let path = match[1].replace(/^\.\//, '');
  try { path = decodeURIComponent(path); } catch { /* A lone percent sign is part of the name. */ }
  const line = Number(match[2] ?? match[3]);
  return { path, ...(line > 0 && { line }) };
}
