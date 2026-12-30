import type { IMarker, Terminal } from '@xterm/xterm';
import { shellReport } from '@yokai/workbench-contract';
import { failure, readReport } from './shell-reports';
import type { PrintedText } from './shell-reports';

/** Lines taken when nothing is selected, and at most of a command that failed. */
const recentLines = 20;
const failedLines = 200;
const maxRuns = 200;

interface Run { command?: string; code?: number; start: IMarker; end?: IMarker }

/** Reads what the terminal shows, and knows which command printed it. */
export function readPrinted(terminal: Terminal) {
  const runs: Run[] = [];
  const handler = terminal.parser.registerOscHandler(shellReport, (data) => {
    const report = readReport(data);
    // A program that draws the whole screen has a buffer of its own, where lines cannot be marked.
    const marker = report && terminal.registerMarker(0) as IMarker | undefined;
    const last = runs.at(-1);
    if (report?.kind === 'started' && marker) {
      runs.push({ ...(report.command && { command: report.command }), start: marker });
      if (runs.length > maxRuns) runs.shift()!.start.dispose();
    } else if (report?.kind === 'prompted' && last && !last.end) {
      last.end = marker;
      last.code = failure(report.code);
    }
    return true;
  });

  /** The lines of these rows, with a line that wraps made one again. */
  function lines(from: number, to: number) {
    const buffer = terminal.buffer.active;
    const found: string[] = [];
    for (let row = from; row < to; row++) {
      const line = buffer.getLine(row);
      if (!line) break;
      const text = line.translateToString(!buffer.getLine(row + 1)?.isWrapped);
      if (line.isWrapped && found.length) found.push(found.pop()! + text);
      else found.push(text);
    }
    while (found.length && !found.at(-1)!.trim()) found.pop();
    while (found.length && !found[0]!.trim()) found.shift();
    return found;
  }
  const bottom = () => terminal.buffer.active.baseY + terminal.rows;

  function printed(text: string, row: number): PrintedText {
    const run = [...runs].reverse().find(({ start }) => !start.isDisposed && start.line <= row);
    if (!run || run.end && run.end.line < row) return { text };
    return { text, ...(run.command && { command: run.command }), ...(run.code !== undefined && { code: run.code }) };
  }

  return {
    all: () => lines(0, bottom()).join('\n'),
    /** What is selected, else the newest lines. Nothing when there is only empty space. */
    chosen(): PrintedText | undefined {
      const place = terminal.getSelectionPosition();
      const text = terminal.getSelection().replace(/\s+$/, '');
      if (place && text) return printed(text, place.start.y);
      const recent = lines(0, bottom()).slice(-recentLines).join('\n');
      if (!recent) return undefined;
      const last = runs.at(-1);
      // The prompt after it is on the last lines too.
      return last && !last.start.isDisposed ? { ...printed(recent, last.start.line), text: recent } : { text: recent };
    },
    /** All the last command printed, or the end of it when that is long. */
    failed({ command, code }: { command?: string; code: number }): PrintedText {
      const last = runs.at(-1);
      const shown = last?.end && !last.start.isDisposed ? lines(last.start.line, last.end.line).slice(-failedLines) : [];
      return { text: shown.join('\n') || 'It printed nothing.', ...(command && { command }), code };
    },
    dispose: () => handler.dispose(),
  };
}
export type Printed = ReturnType<typeof readPrinted>;
