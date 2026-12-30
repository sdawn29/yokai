import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { spawn } from 'node-pty';
import type { TerminalOutput } from '@yokai/workbench-contract';
import { DevServers } from '../src/terminal/dev-servers';
import type { DevServerPlace } from '../src/terminal/dev-servers';

const node = JSON.stringify(process.execPath);
/** Listens on $PORT, else on any port, and says where. `stubborn` ignores being asked to end. */
const program = `
const server = require('node:http').createServer((_, response) => response.end('hi'));
if (process.argv.includes('stubborn')) process.on('SIGTERM', () => {});
server.listen(Number(process.env.PORT) || 0, '127.0.0.1', () => {
  process.stdout.write('\\u001b[32mLocal\\u001b[0m: http://127.0.');
  setTimeout(() => console.log('0.1:' + server.address().port + '/'), 20);
});`;

function service(context: TestContext, options: { quietMs?: number; graceMs?: number } = {}) {
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'yokai-dev-')));
  writeFileSync(path.join(folder, 'server.js'), program);
  const events: TerminalOutput[] = [];
  let changes = 0;
  const servers = new DevServers({
    spawn: (file, args, given) => spawn(file, args, given),
    env: async () => ({ PATH: process.env.PATH ?? '', PORT: '1' }),
    publish: (event) => void events.push(event), changed: () => void changes++, ...options,
  });
  context.after(async () => {
    await servers.dispose();
    rmSync(folder, { recursive: true, force: true });
  });
  const place = (worktree = false, key = 'one'): DevServerPlace => ({ key, projectId: 'project', folder, worktree });
  const until = async (status: string, key = 'one') => {
    for (let tries = 0; servers.state(key).status !== status; tries++) {
      assert.ok(tries < 500, `Expected ${status}, not ${JSON.stringify(servers.state(key))}: ${servers.text(key, 2000)}`);
      await wait(10);
    }
    return servers.state(key);
  };
  return { servers, place, until, events, folder, changes: () => changes };
}

const answers = (url: string) => new Promise<boolean>((resolve) => {
  const socket = connect(Number(new URL(url).port), '127.0.0.1', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

test('a server runs until it is stopped, with everything it started', async (context) => {
  const { servers, place, until, changes } = service(context);
  assert.deepEqual(servers.state('one'), { status: 'stopped' });
  // The shell waits for the server, as package scripts do.
  await servers.start(place(), `${node} server.js; true`);
  assert.equal(servers.state('one').status, 'starting');
  const { url } = await until('running');
  assert.ok(await answers(url!), 'The address is whole, though it came in two pieces');
  await servers.stop('one');
  assert.deepEqual(servers.state('one'), { status: 'stopped' });
  assert.equal(await answers(url!), false);
  assert.equal(changes(), 3);
});

test('one that ignores being asked is ended', async (context) => {
  const { servers, place, until } = service(context, { graceMs: 100 });
  await servers.start(place(), `${node} server.js stubborn`);
  const { url } = await until('running');
  await servers.stop('one');
  assert.equal(await answers(url!), false);
});

test('a worktree gets a port and keeps it, and Local has none', async (context) => {
  const { servers, place, until } = service(context);
  await servers.start(place(true), `${node} server.js`);
  const { url } = await until('running');
  await servers.start(place(true), `${node} server.js`);
  assert.equal((await until('running')).url, url, 'Started again, it has the same address');
  await servers.start(place(false, 'local'), 'echo "port:[$PORT]"; exec sleep 30');
  for (let tries = 0; !servers.text('local', 2000).includes('port:[]'); tries++) { assert.ok(tries < 300, servers.text('local', 2000)); await wait(10); }
});

test('a failure keeps its code and output, and a server that ends by itself is stopped', async (context) => {
  const { servers, place, until } = service(context);
  await servers.start(place(), "printf 'one\\n\\n\\n\\n \\n\\ntwo \\033[31mbroken\\033[0m\\n'; exit 3");
  assert.deepEqual(await until('failed'), { status: 'failed', code: 3 });
  assert.match(servers.text('one', 2000), /^\$ printf .*\none\n\ntwo broken$/s, 'A screen cleared with empty lines is one of them');
  assert.equal(servers.text('one', 11), 'two broken', 'The newest whole lines');
  await servers.start(place(), 'exit 0');
  await until('stopped');
  assert.equal(servers.text('one', 2000), '$ exit 0', 'The last run is gone');
});

test('one that names no address counts as running after a while', async (context) => {
  const { servers, place, until } = service(context, { quietMs: 50 });
  await servers.start(place(), 'exec sleep 30');
  assert.deepEqual(await until('running'), { status: 'running' });
});

test('every thread that opened its output is sent it, in order', async (context) => {
  const { servers, place, until, events } = service(context);
  const [one, two] = [randomUUID(), randomUUID()];
  assert.deepEqual(servers.open(place(), { sessionId: one, cols: 100, rows: 30 }), { data: '', sequence: 0 });
  await servers.start(place(), `${node} server.js`);
  await until('running');
  const late = servers.open(place(), { sessionId: two, cols: 100, rows: 30 });
  assert.match(late.data, /Local/);
  assert.deepEqual(events.map(({ sessionId, slot, sequence }) => [sessionId, slot, sequence]), events.map((_, index) => [one, 'server', index + 1]));
  assert.equal(events.at(-1)!.sequence, late.sequence);
  // Typed in its output, Ctrl+C stops it without a failure.
  servers.write('one', '\u0003');
  await until('stopped');
  await wait(50);
  assert.ok(events.every(({ sessionId }) => sessionId === one || sessionId === two));
});

test('what is dropped is stopped and the rest go on', async (context) => {
  const { servers, place, until } = service(context);
  await Promise.all([servers.start(place(true), `${node} server.js`), servers.start(place(true, 'two'), `${node} server.js`)]);
  const [first, second] = [await until('running'), await until('running', 'two')];
  await servers.drop(({ key }) => key === 'two');
  assert.deepEqual([await answers(first.url!), await answers(second.url!)], [false, true]);
  await servers.dispose();
  assert.equal(await answers(second.url!), false);
  await assert.rejects(servers.start(place(), 'exit 0'), /closing/);
});
