/** Runs each project's dev server, once for every folder its threads work in, and ends all of it. */
import { connect, createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { localLinks, YokaiError } from '@yokai/workbench-contract';
import type { Actions, DevServerState, TerminalOutput } from '@yokai/workbench-contract';
import { clearScreen, PtyOutput } from './terminals';
import type { PtyProcess } from './terminals';

export interface ServerProcess extends Omit<PtyProcess, 'onExit'> {
  /** Leads a session of its own, so it names the group of everything the command started. */
  readonly pid: number;
  onExit(listener: (event: { exitCode: number; signal?: number }) => void): void;
}
export interface DevServerPlace {
  key: string;
  projectId: string;
  folder: string;
  /** A worktree gets a port of its own, as the project's usual one may be taken by Local. */
  worktree: boolean;
}
interface Run {
  pty: ServerProcess;
  /** Printed since the last whole line, until an address is found. */
  line: string;
  /** The port in the address it printed. */
  port?: number;
  /** Not one Yokai is ending. */
  wanted: boolean;
  exited: boolean;
  timer: ReturnType<typeof setTimeout>;
  /** Ends everything it started. */
  ending?: Promise<void>;
}
interface Server {
  place: DevServerPlace;
  state: DevServerState;
  output: PtyOutput;
  /** The threads whose window shows its output. */
  viewers: Set<string>;
  cols: number;
  rows: number;
  port?: number;
  run?: Run;
  /** Starting and stopping happen one after the other. */
  last: Promise<unknown>;
}

const maxServers = 16;
const lineLimit = 8 * 1024;

/** The port asked for when nothing has it, else any that is free. */
async function freePort(preferred?: number): Promise<number> {
  const port = await new Promise<number | undefined>((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(undefined));
    probe.listen(preferred ?? 0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === 'object' && address ? address.port : undefined));
    });
  });
  if (port !== undefined) return port;
  if (preferred === undefined) throw new YokaiError('INTERNAL', 'No free port was found for the dev server.');
  return freePort();
}

const taken = (port: number) => new Promise<boolean>((resolve) => {
  const settle = (answer: boolean) => { socket.destroy(); resolve(answer); };
  const socket = connect({ port, host: 'localhost' }, () => settle(true));
  socket.once('error', () => settle(false)).setTimeout(200, () => settle(false));
});

export class DevServers {
  private readonly servers = new Map<string, Server>();
  private closed = false;

  constructor(private readonly options: {
    spawn: (file: string, args: string[], options: { name: string; cols: number; rows: number; cwd: string; env: Record<string, string> }) => ServerProcess;
    env: () => Promise<Record<string, string>>;
    publish: (event: TerminalOutput) => void;
    /** Some server's state is new. */
    changed: () => void;
    /** How long it may take to end by itself. */
    graceMs?: number;
    /** How long one that prints no address counts as starting. */
    quietMs?: number;
  }) {}

  state(key: string): DevServerState {
    return this.servers.get(key)?.state ?? { status: 'stopped' };
  }

  /** The newest output as plain text. */
  text(key: string, limit: number) {
    const server = this.servers.get(key);
    server?.output.flush();
    // The reset it starts with is not one that the next line takes out.
    const text = stripVTControlCharacters((server?.output.buffer ?? '').replace(clearScreen, '')).replace(/\r+\n/g, '\n').replace(/\r/g, '\n')
      // Some servers clear the screen with a page of empty lines.
      .replace(/[^\P{Cc}\n\t]/gu, '').replace(/\n(?:[ \t]*\n){2,}/g, '\n\n').trimEnd();
    return text.length > limit ? text.slice(text.indexOf('\n', text.length - limit) + 1) : text;
  }

  /** Shows the output in a thread's window from now on. */
  open(place: DevServerPlace, { sessionId, cols, rows }: Pick<Actions['openTerminal']['args'], 'sessionId' | 'cols' | 'rows'>): Actions['openTerminal']['result'] {
    const server = this.server(place);
    server.output.flush();
    server.viewers.add(sessionId);
    this.resize(place.key, cols, rows);
    return { data: server.output.buffer, sequence: server.output.sequence };
  }

  write(key: string, data: string) {
    const run = this.servers.get(key)?.run;
    if (run && !run.exited) run.pty.write(data);
  }

  resize(key: string, cols: number, rows: number) {
    const server = this.servers.get(key);
    if (!server || (server.cols === cols && server.rows === rows)) return;
    Object.assign(server, { cols, rows });
    if (server.run && !server.run.exited) server.run.pty.resize(cols, rows);
  }

  /** Starts it, or starts it again. */
  async start(place: DevServerPlace, command: string) {
    const server = this.server(place);
    const others = [...this.servers.values()].filter((other) => other !== server && (other.run || other.state.status === 'starting'));
    if (others.length >= maxServers) throw new YokaiError('BUSY', 'Stop another dev server first.');
    this.set(server, { status: 'starting' });
    await this.inTurn(server, async () => {
      this.set(server, { status: 'starting' });
      try {
        await this.end(server);
        const env = { ...await this.options.env() };
        delete env.PORT;
        if (place.worktree) env.PORT = String(server.port = await freePort(server.port));
        if (this.closed) throw new YokaiError('CANCELLED', 'Workbench is closing');
        this.run(server, command, env);
      } catch (error) {
        this.set(server, { status: 'failed' });
        throw error instanceof YokaiError ? error : new YokaiError('INTERNAL', 'The dev server could not be started.');
      }
    });
  }

  async stop(key: string) {
    const server = this.servers.get(key);
    if (server) await this.inTurn(server, async () => {
      await this.end(server);
      this.set(server, { status: 'stopped' });
    });
  }

  /** Stops the ones that `keep` turns down, and forgets them. */
  async drop(keep: (place: DevServerPlace) => boolean) {
    await Promise.all([...this.servers.values()].filter(({ place }) => !keep(place)).map(async ({ place: { key } }) => {
      await this.stop(key);
      this.servers.delete(key);
    }));
  }

  get size() {
    return this.servers.size;
  }

  /** Quitting. Each is told at once, before the first wait. */
  async dispose() {
    this.closed = true;
    await Promise.all([...this.servers.values()].map((server) => this.end(server)));
  }

  private server(place: DevServerPlace) {
    let server = this.servers.get(place.key);
    if (!server) {
      const viewers = new Set<string>();
      server = {
        place, viewers, state: { status: 'stopped' }, cols: 80, rows: 24, last: Promise.resolve(),
        output: new PtyOutput((event) => { for (const sessionId of viewers) this.options.publish({ sessionId, slot: 'server', ...event }); }),
      };
      this.servers.set(place.key, server);
    }
    return server;
  }

  private inTurn<T>(server: Server, act: () => Promise<T>) {
    const next = server.last.then(act, act);
    server.last = next.catch(() => {});
    return next;
  }

  private set(server: Server, state: DevServerState) {
    const { status, url, code } = server.state;
    if (state.status === status && state.url === url && state.code === code) return;
    server.state = state;
    this.options.changed();
  }

  private run(server: Server, command: string, env: Record<string, string>) {
    const { place: { folder }, cols, rows, output } = server;
    const [file, args] = process.platform === 'win32' ? ['powershell.exe', ['-Command', command]] : ['/bin/sh', ['-c', command]];
    output.restart(`\u001b[2m$ ${stripVTControlCharacters(command).replace(/\r?\n/g, '\r\n')}\u001b[0m\r\n`);
    const pty = this.options.spawn(file as string, args as string[], { name: 'xterm-256color', cols, rows, cwd: folder, env });
    const run: Run = {
      pty, line: '', wanted: true, exited: false,
      // It may print its address late, or never. One that is still going by now is taken to work.
      timer: setTimeout(() => {
        if (server.run !== run || run.exited || server.state.status !== 'starting') return;
        const [link] = localLinks(stripVTControlCharacters(run.line));
        if (link) this.found(server, run, link.url);
        else this.set(server, { status: 'running' });
      }, this.options.quietMs ?? 10_000).unref(),
    };
    server.run = run;
    pty.onData((data) => {
      if (server.run !== run) return;
      output.add(data, pty);
      if (!server.state.url && run.wanted) this.findAddress(server, run, data);
    });
    pty.onExit(({ exitCode, signal }) => {
      run.exited = true;
      clearTimeout(run.timer);
      if (server.run !== run) return;
      output.flush();
      if (!run.wanted) return;
      // Ctrl+C typed in its output is the person stopping it.
      const interrupted = signal === 2 || exitCode === 130;
      this.set(server, interrupted || (!exitCode && !signal) ? { status: 'stopped' } : { status: 'failed', code: exitCode || 128 + signal! });
      // What the command left behind would hold the port.
      void this.end(server);
    });
  }

  /** Reads whole lines only, as an address can arrive in two pieces. */
  private findAddress(server: Server, run: Run, data: string) {
    const text = run.line + data;
    const end = text.lastIndexOf('\n') + 1;
    run.line = text.slice(end).slice(-lineLimit);
    const [link] = end ? localLinks(stripVTControlCharacters(text.slice(0, end))) : [];
    if (!link) return;
    this.found(server, run, link.url);
  }

  private found(server: Server, run: Run, url: string) {
    clearTimeout(run.timer);
    run.port = Number(new URL(url).port) || undefined;
    this.set(server, { status: 'running', url });
  }

  private async end(server: Server) {
    const { run } = server;
    if (!run) return;
    run.wanted = false;
    clearTimeout(run.timer);
    await (run.ending ??= this.endGroup(run));
    if (server.run === run) server.run = undefined;
    server.output.flush();
  }

  private async endGroup(run: Run) {
    // False once nothing of the group is left.
    const tell = (signal: NodeJS.Signals | 0) => {
      try {
        return process.kill(-run.pty.pid, signal);
      } catch {
        return false;
      }
    };
    const gone = async (ms: number) => {
      const until = performance.now() + ms;
      while (tell(0)) {
        if (performance.now() > until) return false;
        await wait(20);
      }
      return true;
    };
    if (tell('SIGTERM') && !await gone(this.options.graceMs ?? 3_000)) {
      tell('SIGKILL');
      await gone(1_000);
    }
    if (!run.exited) {
      try {
        run.pty.kill();
      } catch { /* It has already gone. */ }
    }
    // A process leaves its group a moment before its port is free, which the next run may need.
    for (let tries = 0; run.port && tries < 50 && await taken(run.port); tries++) await wait(20);
  }
}
