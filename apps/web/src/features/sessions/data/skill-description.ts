const limit = 360;

function clean(text: string) {
  const value = text.replace(/\s+/g, ' ').trim();
  return value.length > limit ? value.slice(0, limit - 1).trimEnd() + '…' : value;
}

/** What a skill file says it is for: its front matter `description`, else its first paragraph. */
export function skillDescription(text: string): string | undefined {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const lines = front?.[1]?.split(/\r?\n/) ?? [];
  const start = lines.findIndex((line) => /^description\s*:/.test(line));
  if (start >= 0) {
    const first = lines[start]!.replace(/^description\s*:\s*/, '');
    const block = /^[>|][+-]?$/.test(first);
    const rest: string[] = [];
    if (block || first === '') {
      for (const line of lines.slice(start + 1)) {
        if (!/^\s/.test(line) && line !== '') break;
        rest.push(line.trim());
      }
    }
    const value = (block || first === '' ? rest.join(' ') : first).replace(/^(["'])([\s\S]*)\1$/, '$2');
    if (value.trim()) return clean(value);
  }
  const body = front ? text.slice(front[0].length) : text;
  const paragraph = body.split(/\r?\n\s*\r?\n/).map((part) => part.trim()).find((part) => part && !part.startsWith('#'));
  return paragraph ? clean(paragraph) : undefined;
}
