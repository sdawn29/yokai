/** Addresses of this computer in terminal output, such as the one a development server prints. */
import { isLocalAddress, webAddress } from './browser';

export interface LocalLink { start: number; end: number; url: string }

const address = /\bhttps?:\/\/(?:(?:[\w-]+\.)*localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\])(?::\d{1,5})?(?:[/?#][^\s"'<>`│┃|]*)?(?![\w.:@-]*@)/gi;

/** What is linked is what is shown, so output cannot lead anywhere it does not say. */
export function localLinks(text: string): LocalLink[] {
  return [...text.matchAll(address)].flatMap((match) => {
    let shown = match[0].replace(/[.,;:!?]+$/, '');
    // A closing bracket belongs to the sentence unless the address opened it.
    for (const [open, close] of [['(', ')'], ['[', ']']] as const) {
      while (shown.endsWith(close) && shown.split(close).length > shown.split(open).length) shown = shown.slice(0, -1);
    }
    // More of a name follows, such as `localhost.example.com`.
    if (/^[\w-]|^\.\w/.test(text.slice(match.index + shown.length))) return [];
    // Every address of this computer is what a server says it listens on, not one to open.
    const url = webAddress(shown.replace(/^(https?:\/\/)(?:0\.0\.0\.0|\[::\])/i, '$1localhost'));
    return url && isLocalAddress(url) ? [{ start: match.index, end: match.index + shown.length, url }] : [];
  });
}
