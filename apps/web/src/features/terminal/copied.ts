import type { PrintedText } from './shell-reports';

let copied: PrintedText | undefined;
const plain = (text: string) => text.replace(/\r\n?/g, '\n').trim();

export function noteCopied(printed: PrintedText) { copied = { ...printed, text: plain(printed.text) }; }

/** What was last copied in a terminal, when this is it and is more than one line. A word or a path is pasted as it is. */
export function copiedFromTerminal(pasted: string) {
  const text = plain(pasted);
  return copied && copied.text === text && text.includes('\n') ? copied : undefined;
}
