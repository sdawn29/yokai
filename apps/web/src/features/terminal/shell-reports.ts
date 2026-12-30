import { shellReport } from '@yokai/workbench-contract';

/** Terminal text on its way to an agent: what printed it, and the code that failed with, when the shell tells. */
export interface PrintedText { text: string; command?: string; code?: number }

export type ShellReport = { kind: 'started'; command?: string } | { kind: 'prompted'; code: number };

/** Codes of a command the person stopped or paused, or whose reader went away, as with a pager that was quit. */
const notFailures = new Set([0, 130, 141, 146, 148]);
export const failure = (code: number) => notFailures.has(code) ? undefined : code;

/** What Yokai's shell hook says within `OSC 6973`. Any program can print one too, so it is only ever shown. */
export function readReport(data: string): ShellReport | undefined {
  const body = data.slice(2);
  if (data.startsWith('C;')) {
    const command = body.replace(/\p{Cc}+/gu, ' ').trim().slice(0, 500);
    return { kind: 'started', ...(command && { command }) };
  }
  return data.startsWith('D;') && /^\d{1,10}$/.test(body) ? { kind: 'prompted', code: Number(body) } : undefined;
}

const start = `\u001b]${shellReport};`;
const end = '\u0007';
const longest = 4096;

/** Finds the reports in output that arrives in pieces. `rest` is the beginning of one that may go on in the next piece. */
export function findReports(output: string): { reports: ShellReport[]; rest: string } {
  const reports: ShellReport[] = [];
  let at = 0;
  for (;;) {
    const from = output.indexOf(start, at);
    if (from < 0) break;
    const to = output.indexOf(end, from);
    if (to < 0) return { reports, rest: output.length - from > longest ? '' : output.slice(from) };
    const report = readReport(output.slice(from + start.length, to));
    if (report) reports.push(report);
    at = to + 1;
  }
  const escape = output.lastIndexOf('\u001b');
  const rest = escape >= at ? output.slice(escape) : '';
  return { reports, rest: rest && start.startsWith(rest) ? rest : '' };
}

/** What to call a tab by the command that runs in it: the program and at most what it was told to do. */
export function programName(command: string | undefined) {
  const words = (command ?? '').split(/\s+/).filter(Boolean);
  // Settings before a command can hold a secret.
  while (words[0] && /^\w+=/.test(words[0])) words.shift();
  const program = words[0]?.split('/').at(-1);
  if (!program || !/^[\w.@+-]{1,24}$/.test(program)) return undefined;
  return words[1] && /^[a-z][a-z0-9:_-]{0,19}$/i.test(words[1]) ? `${program} ${words[1]}` : program;
}
