import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { terminalLimits } from '@yokai/workbench-contract';
import type { TerminalOutput } from '@yokai/workbench-contract';
import { shellEnv, Terminals, userShell } from '../src/terminal/terminals';
import type { PtyProcess } from '../src/terminal/terminals';

function fakePty() {
  let data: (value: string) => void = () => {};
  let exit: (event: { exitCode: number }) => void = () => {};
  const calls = { written: [] as string[], sizes: [] as number[][], killed: 0, paused: 0, resumed: 0 };
  const pty: PtyProcess & { process: string } = {
    process: 'zsh',
    write: (value) => { calls.written.push(value); },
    resize: (cols, rows) => { calls.sizes.push([cols, rows]); },
    kill: () => { calls.killed++; },
    pause: () => { calls.paused++; },
    resume: () => { calls.resumed++; },
    onData: (listener) => { data = listener; },
    onExit: (listener) => { exit = listener; },
  };
  return { pty, calls, print: (value: string) => data(value), end: (exitCode: number) => exit({ exitCode }) };
}

function service() {
  const shells: ReturnType<typeof fakePty>[] = [];
  const events: TerminalOutput[] = [];
  const spawned: { file: string; args: string[]; cwd: string }[] = [];
  const terminals = new Terminals({
    spawn: (file, args, { cwd }) => {
      spawned.push({ file, args, cwd });
      const fake = fakePty();
      shells.push(fake);
      return fake.pty;
    },
    publish: (event) => { events.push(event); },
    shell: { file: '/bin/zsh', args: ['-l'] },
    env: {},
    platform: 'darwin',
  });
  return { terminals, shells, events, spawned };
}

const target = () => ({ sessionId: randomUUID(), slot: 'terminal' as const, cols: 80, rows: 24 });

test('starts one shell per slot and replays its output', async () => {
  const { terminals, shells, events, spawned } = service();
  const at = target();
  assert.deepEqual(terminals.open(at, '/work'), { data: '', sequence: 0 });
  assert.deepEqual(spawned, [{ file: '/bin/zsh', args: ['-l'], cwd: '/work' }]);
  shells[0]!.print('one ');
  shells[0]!.print('two');
  await wait(40);
  assert.deepEqual(events.map(({ data, sequence }) => ({ data, sequence })), [{ data: 'one two', sequence: 1 }]);
  // Output still waiting to be sent is part of the reply, under its own number.
  shells[0]!.print('!');
  assert.deepEqual(terminals.open({ ...at, cols: 100 }, '/work'), { data: 'one two!', sequence: 2 });
  assert.equal(events.length, 2);
  assert.equal(shells.length, 1);
  assert.deepEqual(shells[0]!.calls.sizes, [[100, 24]]);
});

test('keeps only the newest output and makes a fast shell wait', () => {
  const { terminals, shells } = service();
  const at = target();
  terminals.open(at, '/work');
  shells[0]!.print(`${'old\n'.repeat(terminalLimits.scrollback / 4)}newest\n`);
  assert.equal(shells[0]!.calls.paused, 1);
  const { data } = terminals.open(at, '/work');
  assert.equal(shells[0]!.calls.resumed, 1);
  assert.ok(data.length <= terminalLimits.scrollback);
  assert.ok(data.startsWith('old\n') && data.endsWith('newest\n'));
});

test('asks before ending a running program', () => {
  const { terminals, shells } = service();
  const at = target();
  terminals.open(at, '/work');
  shells[0]!.pty.process = 'node';
  assert.deepEqual(terminals.close(at), { busy: true });
  assert.equal(shells[0]!.calls.killed, 0);
  assert.deepEqual(terminals.close({ ...at, force: true }), {});
  assert.equal(shells[0]!.calls.killed, 1);
});

test('treats sh as idle under the name it really runs as', () => {
  const shell = fakePty();
  const terminals = new Terminals({ spawn: () => shell.pty, publish: () => {}, shell: { file: '/bin/sh', args: ['-l'] }, env: {}, platform: 'darwin' });
  const at = target();
  terminals.open(at, '/work');
  shell.pty.process = 'bash';
  assert.deepEqual(terminals.close(at), {});
});

test('keeps an ended shell until it is restarted', () => {
  const { terminals, shells, events } = service();
  const at = target();
  terminals.open(at, '/work');
  shells[0]!.print('bye');
  shells[0]!.end(3);
  assert.deepEqual(events.at(-1)?.exit, { code: 3 });
  terminals.write({ ...at, data: 'x' });
  assert.deepEqual(shells[0]!.calls.written, []);
  assert.deepEqual(terminals.open(at, '/work'), { data: 'bye', sequence: 2, exit: { code: 3 } });
  assert.deepEqual(terminals.open({ ...at, restart: true }, '/work'), { data: '', sequence: 0 });
  assert.equal(shells.length, 2);
});

test('clears what a view opened later would show, but not how to paste or which command runs', () => {
  const { terminals, shells, events } = service();
  const at = target();
  terminals.open(at, '/work');
  shells[0]!.print('\u001b[?2004hold\u001b]6973;D;1\u0007$ ');
  terminals.clear(at);
  assert.deepEqual(events.at(-1), { sessionId: at.sessionId, slot: 'terminal', sequence: 2, data: '\u001b[H\u001b[2J\u001b[3J' });
  // The shell draws its prompt again.
  assert.deepEqual(shells[0]!.calls.written, ['\f']);
  assert.deepEqual(terminals.open(at, '/work'), { data: '\u001b[?2004h', sequence: 2 });
  // A program that runs is not typed into.
  shells[0]!.pty.process = 'node';
  shells[0]!.print('\u001b[?2004l\u001b]6973;C;pnpm dev\u0007ready');
  terminals.clear(at);
  assert.deepEqual(shells[0]!.calls.written, ['\f']);
  assert.equal(terminals.open(at, '/work').data, '\u001b]6973;C;pnpm dev\u0007');
});

test('ends a thread\'s shells without touching the others', () => {
  const { terminals, shells } = service();
  const first = target();
  terminals.open(first, '/work');
  terminals.open({ ...first, slot: 'terminal-2' }, '/work');
  terminals.open(target(), '/work');
  terminals.closeSession(first.sessionId);
  assert.deepEqual(shells.map(({ calls }) => calls.killed), [1, 1, 0]);
  terminals.dispose();
  assert.deepEqual(shells.map(({ calls }) => calls.killed), [1, 1, 1]);
});

test('reports a shell that will not start', () => {
  const terminals = new Terminals({ spawn: () => { throw new Error('posix_spawnp failed.'); }, publish: () => {},
    shell: { file: '/missing', args: [] }, env: {}, platform: 'darwin' });
  assert.throws(() => terminals.open(target(), '/work'), { code: 'INTERNAL' });
});

test('gives the shell the user environment without the app\'s own', () => {
  assert.deepEqual(userShell('darwin', { SHELL: '/bin/zsh' }), { file: '/bin/zsh', args: ['-l'] });
  assert.equal(userShell('win32', {}).file, 'powershell.exe');
  assert.deepEqual(shellEnv({ HOME: '/home', ELECTRON_RUN_AS_NODE: '1', YOKAI_SECRET: 'x', npm_config_x: 'y', COLORTERM: 'truecolor' }, 'darwin'),
    { HOME: '/home', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', TERM_PROGRAM: 'Yokai' });
});
