import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { confines } from '../src/extension/sandbox';
import { startExtensionHost } from '../src/extension/start-host';
import { Supervisor } from '../src/extension/supervisor';

test('only an extension that names no programs is sandboxed, and only on macOS', () => {
  assert.equal(confines({}, 'darwin'), true);
  assert.equal(confines({ programs: [] }, 'darwin'), true);
  assert.equal(confines({ programs: ['git'] }, 'darwin'), false);
  assert.equal(confines({}, 'linux'), false);
});

test('a sandboxed extension reads its own folder and reaches nothing else',
  { skip: process.platform !== 'darwin' && 'macOS only', timeout: 20_000 }, async (context) => {
    const base = await mkdtemp(path.join(tmpdir(), 'yokai-sandbox-'));
    const root = path.join(base, 'extension');
    const secret = path.join(base, 'secret');
    await mkdir(root);
    await writeFile(secret, 'token');
    await symlink(secret, path.join(root, 'link'));
    await writeFile(path.join(root, 'own'), 'mine');
    const server = createServer((socket) => socket.end());
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    const { port } = server.address() as AddressInfo;
    const entry = path.join(root, 'entry.cjs');
    // The SDK is the one a first-party extension imports.
    await writeFile(entry, `const fs = require('node:fs'), net = require('node:net'), child = require('node:child_process');
      exports.activate = (context) => {
        context.commands.register('fixture.host.run', async () => {
          const tried = (action) => { try { return String(action()); } catch (error) { return error.code; } };
          const connect = () => new Promise((resolve) => {
            const socket = net.connect(${port}, '127.0.0.1', () => { socket.destroy(); resolve('connected'); });
            socket.on('error', (error) => resolve(error.code));
          });
          return { message: [
            tried(() => fs.readFileSync(__dirname + '/own')),
            tried(() => fs.readFileSync(${JSON.stringify(secret)})),
            tried(() => fs.readFileSync(__dirname + '/link')),
            tried(() => fs.writeFileSync(__dirname + '/new', 'x')),
            tried(() => child.execFileSync('/bin/echo', ['ran'])),
            await connect(),
          ].join() };
        });
      };`);
    const transport = startExtensionHost(root, {}, process.execPath, true);
    const exited = new Promise<void>((resolve) => { transport.onExit(resolve); });
    context.after(async () => {
      transport.kill();
      server.close();
      await exited;
      await rm(base, { recursive: true, force: true });
    });
    const supervisor = new Supervisor(transport, () => {}, () => {});
    await supervisor.call({ op: 'activate', entry, manifest: {
      sdkVersion: 1, id: 'fixture.host', name: 'Host', version: '1.0.0', main: 'entry.cjs',
      contributes: { commands: [{ id: 'fixture.host.run', title: 'Run' }], views: [], tools: [] },
    } });
    const { message } = await supervisor.call({ op: 'command', contribution: 'fixture.host.run' }) as { message: string };
    assert.equal(message, 'mine,EPERM,EPERM,EPERM,EPERM,EPERM');
  });
