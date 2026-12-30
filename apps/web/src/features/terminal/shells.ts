import { create } from 'zustand';
import type { Actions, TerminalOutput } from '@yokai/workbench-contract';
import { workbenchClient } from '../../platform/client';
import { failure, findReports, programName } from './shell-reports';

interface Shell {
  sequence: number;
  /** The beginning of a report that has not all arrived. */
  rest: string;
  /** Counts the commands started. */
  runs: number;
  running?: { command?: string };
  failed?: { command?: string; code: number };
  exit?: number;
  /** The program that runs, once it has for a moment, so that a quick command does not make the tab blink. */
  program?: string;
}
const fresh: Shell = { sequence: 0, rest: '', runs: 0 };
/** How long a command runs before the tab is named for it. */
const nameAfterMs = 400;

/** What each shell is doing, as its tab needs that while its view is not open. */
const useShells = create<Partial<Record<string, Shell>>>()(() => ({}));
const keyOf = (sessionId: string, slot: string) => `${sessionId}:${slot}`;
export const useShell = (sessionId: string | undefined, slot: string) => useShells((shells) => shells[keyOf(sessionId ?? '', slot)]);

function after(shell: Shell, { sequence, data = '', exit }: Pick<TerminalOutput, 'sequence' | 'data' | 'exit'>): Shell {
  const { reports, rest } = findReports(shell.rest + data);
  let next: Shell = { ...shell, sequence, rest };
  for (const report of reports) {
    if (report.kind === 'started') next = { ...next, runs: next.runs + 1, running: report, failed: undefined, program: undefined };
    else if (next.running) {
      const code = failure(report.code);
      next = { ...next, running: undefined, program: undefined, failed: code === undefined ? undefined : { ...next.running.command && { command: next.running.command }, code } };
    }
  }
  return exit ? { ...next, running: undefined, program: undefined, failed: undefined, exit: exit.code } : next;
}

function change(key: string, next: Partial<Shell>) {
  useShells.setState((shells) => ({ [key]: { ...shells[key] ?? fresh, ...next } }));
}

let watching = false;
/** Follows every shell from the first that is opened on. */
function watch() {
  if (watching) return;
  watching = true;
  workbenchClient.terminals.subscribe((event) => {
    const key = keyOf(event.sessionId, event.slot);
    // One that has not been opened here is read from the start when it is.
    const before = event.sequence === 1 ? fresh : useShells.getState()[key];
    if (!before || event.sequence <= before.sequence) return;
    const next = after(before, event);
    change(key, next);
    if (!next.running || next.runs === before.runs) return;
    window.setTimeout(() => {
      const now = useShells.getState()[key];
      if (now?.running && now.runs === next.runs) change(key, { program: programName(now.running.command) });
    }, nameAfterMs);
  });
}

/** Opens the slot's shell. All it has printed is read again when some of that was missed. */
export async function openShell(args: Actions['openTerminal']['args']) {
  watch();
  const key = keyOf(args.sessionId, args.slot);
  if (args.restart) forgetShell(args.sessionId, args.slot);
  const state = await workbenchClient.terminals.open(args);
  // What it printed since may have arrived first.
  if ((useShells.getState()[key]?.sequence ?? -1) < state.sequence) {
    const next = after(fresh, state);
    useShells.setState({ [key]: { ...next, program: programName(next.running?.command) } });
  }
  return state;
}

/** The slot's next shell has nothing to do with this one. */
export function forgetShell(sessionId: string, slot: string) {
  useShells.setState({ [keyOf(sessionId, slot)]: undefined });
}

export function dismissFailure(sessionId: string, slot: string) {
  change(keyOf(sessionId, slot), { failed: undefined });
}
