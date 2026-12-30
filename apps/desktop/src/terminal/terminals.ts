import path from 'node:path';
import { shellReport, terminalLimits, YokaiError } from '@yokai/workbench-contract';
import type { Actions, TerminalOutput, WorkspaceTerminalTab } from '@yokai/workbench-contract';

/** The part of a node-pty process the service uses, so tests can stand one in. */
export interface PtyProcess {
  /** The name of the program in the foreground. */
  readonly process: string;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  pause(): void;
  resume(): void;
  onData(listener: (data: string) => void): void;
  onExit(listener: (event: { exitCode: number }) => void): void;
}
export type SpawnPty = (file: string, args: string[], options: {
  name: string; cols: number; rows: number; cwd: string; env: Record<string, string>;
}) => PtyProcess;
export interface Shell { file: string; args: string[] }

/** How long output gathers before it is sent, and how much may gather before the shell is made to wait. */
const flushDelayMs = 12;
const pendingLimit = 64 * 1024;
const maxTerminals = 32;

export function userShell(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): Shell {
  return platform === 'win32' ? { file: 'powershell.exe', args: [] } : { file: env.SHELL || '/bin/sh', args: ['-l'] };
}

/** The user's environment without what belongs to Electron, Yokai or the script that started it. */
export function shellEnv(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Record<string, string> {
  const own = /^(ELECTRON_|YOKAI_|npm_)/i;
  const rest = Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] =>
    entry[1] !== undefined && !own.test(entry[0]) && entry[0] !== 'COLORTERM' && entry[0] !== 'NODE_OPTIONS'));
  // An app opened from the Dock has no locale, which breaks non-ASCII text.
  if (platform === 'darwin' && !rest.LANG && !rest.LC_ALL) rest.LANG = 'en_US.UTF-8';
  return { ...rest, TERM: 'xterm-256color', TERM_PROGRAM: 'Yokai' };
}

/** Keeps the newest output, cut at a line so no escape sequence is split. */
function tail(text: string) {
  if (text.length <= terminalLimits.scrollback) return text;
  const cut = text.slice(-terminalLimits.scrollback);
  return cut.slice(cut.indexOf('\n') + 1);
}

/** Empties a terminal and puts it back as it started. */
export const clearScreen = '\u001bc';

/** Empties the screen and what scrolled off it, and leaves the modes a program has set. */
const eraseAll = '\u001b[H\u001b[2J\u001b[3J';
const reports = new RegExp(`\\u001b\\]${shellReport};[^\\u0007]*\\u0007`, 'g');
/** Marks what is pasted, so that a shell does not run it line by line. */
const [markPastes, plainPastes] = ['\u001b[?2004h', '\u001b[?2004l'];

/** What one program prints: sent in batches, with the newest kept for a view that opens later. */
export class PtyOutput {
  buffer = '';
  sequence = 0;
  private pending = '';
  private paused?: PtyProcess;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly send: (event: { sequence: number; data: string }) => void) {}

  add(data: string, pty: PtyProcess) {
    this.pending += data;
    if (this.pending.length >= pendingLimit && !this.paused) {
      this.paused = pty;
      pty.pause();
    }
    this.timer ??= setTimeout(() => this.flush(), flushDelayMs);
  }

  flush() {
    this.close();
    const data = this.pending;
    if (!data) return;
    this.pending = '';
    this.buffer = tail(this.buffer + data);
    this.send({ sequence: ++this.sequence, data });
    const { paused } = this;
    this.paused = undefined;
    paused?.resume();
  }

  /** Starts again on an empty screen, in every view that shows it. */
  restart(data: string) {
    this.flush();
    this.buffer = clearScreen + data;
    this.send({ sequence: ++this.sequence, data: this.buffer });
  }

  /** Forgets what was printed, except what a view opened later must know: how to paste, and the command that runs. */
  clear() {
    this.flush();
    const report = this.buffer.match(reports)?.at(-1);
    const marks = this.buffer.lastIndexOf(markPastes) > this.buffer.lastIndexOf(plainPastes);
    this.buffer = `${marks ? markPastes : ''}${report?.includes(';C;') ? report : ''}`;
    this.send({ sequence: ++this.sequence, data: eraseAll });
  }

  close() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}

interface Terminal {
  pty: PtyProcess;
  cols: number;
  rows: number;
  output: PtyOutput;
  exit?: { code: number };
}

type Target = { sessionId: string; slot: WorkspaceTerminalTab };
/** The dev server's own tab is not one of these. */
type Own<Args> = Omit<Args, 'slot'> & Target;

export class Terminals {
  private readonly terminals = new Map<string, Terminal & Target>();

  constructor(private readonly options: {
    spawn: SpawnPty;
    publish: (event: TerminalOutput) => void;
    shell: Shell;
    env: Record<string, string>;
    platform: NodeJS.Platform;
  }) {}

  /** Starts the slot's shell, or returns what the running one has printed. */
  open({ sessionId, slot, cols, rows, restart }: Own<Actions['openTerminal']['args']>, cwd: string): Actions['openTerminal']['result'] {
    let terminal = this.find({ sessionId, slot });
    if (terminal?.exit && restart) {
      this.forget(terminal);
      terminal = undefined;
    }
    if (terminal) {
      terminal.output.flush();
      this.resize({ sessionId, slot, cols, rows });
    } else {
      terminal = this.start({ sessionId, slot }, cols, rows, cwd);
    }
    return { data: terminal.output.buffer, sequence: terminal.output.sequence, ...(terminal.exit ? { exit: terminal.exit } : {}) };
  }

  write({ sessionId, slot, data }: Own<Actions['writeTerminal']['args']>) {
    const terminal = this.find({ sessionId, slot });
    if (!terminal || terminal.exit) return;
    terminal.pty.write(data);
  }

  resize({ sessionId, slot, cols, rows }: Own<Actions['resizeTerminal']['args']>) {
    const terminal = this.find({ sessionId, slot });
    if (!terminal || terminal.exit || (terminal.cols === cols && terminal.rows === rows)) return;
    terminal.pty.resize(cols, rows);
    terminal.cols = cols;
    terminal.rows = rows;
  }

  clear(target: Target) {
    const terminal = this.find(target);
    if (!terminal) return;
    terminal.output.clear();
    // Ctrl+L, on which a shell draws its prompt again. A running program would take it as typed.
    if (!terminal.exit && !this.busy(terminal)) terminal.pty.write('\f');
  }

  close({ sessionId, slot, force }: Own<Actions['closeTerminal']['args']>): Actions['closeTerminal']['result'] {
    const terminal = this.find({ sessionId, slot });
    if (!terminal) return {};
    if (!force && this.busy(terminal)) return { busy: true };
    this.forget(terminal);
    return {};
  }

  closeSession(sessionId: string) {
    for (const terminal of this.terminals.values()) if (terminal.sessionId === sessionId) this.forget(terminal);
  }

  dispose() {
    for (const terminal of this.terminals.values()) this.forget(terminal);
  }

  private key({ sessionId, slot }: Target) {
    return `${sessionId}:${slot}`;
  }

  private find(target: Target) {
    return this.terminals.get(this.key(target));
  }

  private busy({ pty, exit }: Terminal) {
    // Windows reports the terminal's name instead of the foreground program.
    if (exit || this.options.platform === 'win32') return false;
    const name = (value: string) => path.basename(value).replace(/^-/, '');
    const shell = name(this.options.shell.file);
    // `sh` is often another shell under that name, and reports itself as that one.
    return ![shell, ...(shell === 'sh' ? ['bash', 'dash'] : [])].includes(name(pty.process));
  }

  private start(target: Target, cols: number, rows: number, cwd: string) {
    if (this.terminals.size >= maxTerminals) throw new YokaiError('BUSY', 'Close a terminal before opening another.');
    const { shell, env, spawn } = this.options;
    let pty: PtyProcess;
    try {
      pty = spawn(shell.file, shell.args, { name: 'xterm-256color', cols, rows, cwd, env });
    } catch {
      throw new YokaiError('INTERNAL', 'The shell could not be started.');
    }
    const terminal: Terminal & Target = {
      ...target, pty, cols, rows, output: new PtyOutput((event) => this.options.publish({ ...target, ...event })),
    };
    const key = this.key(target);
    this.terminals.set(key, terminal);
    pty.onData((data) => {
      if (this.terminals.get(key) !== terminal) return;
      terminal.output.add(data, pty);
    });
    pty.onExit(({ exitCode }) => {
      if (this.terminals.get(key) !== terminal) return;
      terminal.output.flush();
      terminal.exit = { code: exitCode };
      this.options.publish({ ...target, sequence: ++terminal.output.sequence, exit: terminal.exit });
    });
    return terminal;
  }

  private forget(terminal: Terminal & Target) {
    terminal.output.close();
    this.terminals.delete(this.key(terminal));
    if (!terminal.exit) {
      try {
        terminal.pty.kill();
      } catch {
        // The shell has already gone.
      }
    }
  }
}
