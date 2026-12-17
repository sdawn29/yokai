/** Syntax that ties one block to another, so the text has to be parsed whole. */
const spanning = [
  /^ {0,3}(?:>[ \t]*)*\[[^\]\n]+\]:/m, // link and footnote definitions apply to the whole text
  /\[\^[^\]\s]+\]/, // footnotes are numbered across the whole text
  /^ {0,3}<(?![a-z][a-z0-9+.-]*:)[a-z!/?]/im, // a raw HTML block can stay open past a blank line
];
const fence = /^ {0,3}(`{3,}|~{3,})/;
/** After a blank line these still belong to what is above: indented content or the next item of a list. */
const continuation = /^(?:[ \t]|(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$))/;

/**
 * Cuts Markdown at blank lines that close every open block, so each piece renders as it would inside the whole and a
 * streaming reply only re-renders its last one. Text with syntax that spans blocks stays in one piece.
 */
export function splitBlocks(text: string): { text: string; offset: number }[] {
  const whole = [{ text, offset: 0 }];
  const blocks: { text: string; offset: number }[] = [];
  let open: string | undefined;
  let math = false;
  let start = 0;
  let blank = false;
  let offset = 0;
  let prose = '';
  for (const line of text.split(/(?<=\n)/)) {
    const marker = fence.exec(line)?.[1];
    if (open) {
      if (marker && marker[0] === open[0] && marker.length >= open.length && !line.trim().slice(marker.length)) open = undefined;
    } else if (!line.trim()) {
      blank = !math;
    } else {
      if (blank && !continuation.test(line)) {
        blocks.push({ text: text.slice(start, offset), offset: start });
        start = offset;
      }
      blank = false;
      // An info string with a backtick makes a line of backticks an inline code span.
      if (marker && !(marker[0] === '`' && line.trim().slice(marker.length).includes('`'))) open = marker;
      else {
        prose += line;
        if ((line.split('$$').length - 1) % 2) math = !math;
      }
    }
    offset += line.length;
  }
  if (spanning.some((pattern) => pattern.test(prose))) return whole;
  blocks.push({ text: text.slice(start), offset: start });
  return blocks;
}
