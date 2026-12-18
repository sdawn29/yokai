import { plainMentions, replyParts } from '@yokai/workbench-contract';
import type { AgentTurnView } from '@yokai/workbench-contract';

/** More than anyone steps through, and a single letter in a long thread has no end of them. */
export const findLimit = 500;
const before = 14;
const after = 60;

export interface FindMatch {
  turnId: string;
  /** Which message of the turn: `prompt`, `steer-0` or `reply`. */
  part: string;
  /** Which occurrence this is within that message, as the screen is searched by it too. */
  nth: number;
  author: 'You' | 'Agent';
  /** The line around the match, in three pieces. */
  snippet: [string, string, string];
}

export function findPattern(query: string): RegExp | undefined {
  const wanted = query.trim();
  return wanted ? new RegExp(wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : undefined;
}

/** Markdown as it roughly reads, so a link's address or an emphasis mark is not a match. */
function plain(markdown: string) {
  return markdown
    .replace(/^ {0,3}(```|~~~).*$/gm, '')
    .replace(/!?\[([^\]]*)\]\((?:<[^>]*>|[^)\s]*)[^)]*\)/g, '$1')
    .replace(/^ {0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\*\*|__|~~|`|(?<!\w)\*|\*(?!\w)/g, '');
}

function snippet(text: string, at: number, length: number): FindMatch['snippet'] {
  const start = text.lastIndexOf('\n', at) + 1;
  const newline = text.indexOf('\n', at + length);
  const end = newline < 0 ? text.length : newline;
  let from = Math.max(start, at - before);
  // Starts at a word, not partway through one.
  if (from > start) from = Math.max(start, text.lastIndexOf(' ', from) + 1);
  return [text.slice(from, at), text.slice(at, at + length), text.slice(at + length, Math.min(end, at + length + after))];
}

/** Every place the query appears in what was said, oldest first. Tool activity is not searched. */
export function findMatches(turns: AgentTurnView[], query: string): FindMatch[] {
  const pattern = findPattern(query);
  const matches: FindMatch[] = [];
  if (!pattern) return matches;
  for (const turn of turns) {
    const parts: [string, FindMatch['author'], string][] = [
      ['prompt', 'You', plainMentions(turn.prompt)],
      ...(turn.steers ?? []).map((text, index): [string, FindMatch['author'], string] => [`steer-${index}`, 'You', plainMentions(text)]),
      ...replyParts(turn).flatMap((part): [string, 'Agent', string][] =>
        part.kind === 'text' ? [[part.key, 'Agent', plain(part.text)]] : []),
    ];
    for (const [part, author, text] of parts) {
      let nth = 0;
      for (const found of text.matchAll(pattern)) {
        matches.push({ turnId: turn.id, part, nth: nth++, author, snippet: snippet(text, found.index, found[0].length) });
        if (matches.length === findLimit) return matches;
      }
    }
  }
  return matches;
}
