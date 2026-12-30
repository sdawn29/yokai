import type { IBufferCellPosition, Terminal } from '@xterm/xterm';
import { localLinks } from '@yokai/workbench-contract';
import { fileLinks } from './file-links';

/** Where a link leads. Each kind is one only while there is somewhere to open it. */
export interface LinkOpeners { page?(url: string): void; file?(path: string, line?: number): void }

/** Rows an address may wrap over. */
const maxRows = 16;

/** Makes this computer's own addresses in the output open where the thread's pages do, and the paths of files in Files. */
export function linkOutput(terminal: Terminal, openers: () => LinkOpeners) {
  return terminal.registerLinkProvider({
    provideLinks(row, callback) {
      const { page, file } = openers();
      if (!page && !file) return callback(undefined);
      const buffer = terminal.buffer.active;
      let first = row - 1;
      while (first > 0 && row - first < maxRows && buffer.getLine(first)?.isWrapped) first--;
      let text = '';
      // Where each character is, as a wide one takes two cells and some take several characters.
      const cells: IBufferCellPosition[] = [];
      for (let y = first; y < first + maxRows * 2; y++) {
        const line = buffer.getLine(y);
        if (!line || y > first && !line.isWrapped) break;
        for (let x = 0; x < line.length; x++) {
          const cell = line.getCell(x);
          if (!cell?.getWidth()) continue;
          const characters = cell.getChars() || ' ';
          text += characters;
          for (let at = 0; at < characters.length; at++) cells.push({ x: x + 1, y: y + 1 });
        }
      }
      const found = [
        ...(page ? localLinks(text).map(({ start, end, url }) => ({ start, end, open: () => openers().page?.(url) })) : []),
        ...(file ? fileLinks(text).map(({ start, end, path, line }) => ({ start, end, open: () => openers().file?.(path, line) })) : []),
      ];
      callback(found.map(({ start, end, open }) => ({
        text: text.slice(start, end), range: { start: cells[start]!, end: cells[end - 1]! },
        activate: (event: MouseEvent) => { if (event.button === 0) open(); },
      })).filter(({ range }) => range.start.y <= row && range.end.y >= row));
    },
  });
}
