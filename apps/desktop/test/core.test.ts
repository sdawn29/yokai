import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { ExtensionManifest } from '@yokai/sdk';
import { discover } from '../src/extension/discovery';
import { ExtensionManager } from '../src/extension/manager';
import { Supervisor } from '../src/extension/supervisor';

const sampleFolder = path.resolve('../../extensions/example');
const IDs = { extension: 'example.hello', command: 'example.hello.greet', view: 'example.hello.panel', tool: 'example.hello.echo' };

function harness(context: TestContext) {
  const children: ChildProcess[] = [];
  const manager = new ExtensionManager(() => {
    const child = fork(path.join(__dirname, '../src/extension/entry.js'), [], { env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    children.push(child);
    return {
      send: (message) => { child.send(message); },
      kill: () => { child.kill(); },
      onMessage: (callback) => { child.on('message', callback); },
      onExit: (callback) => { child.once('exit', callback); child.once('error', callback); },
    };
  });
  context.after(async () => {
    await manager.shutdown();
    for (const child of children) child.kill();
  });
  return { manager, children };
}

async function fixture(context: TestContext, source = '', edit?: (manifest: ExtensionManifest) => void) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-test-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const manifest = JSON.parse(await readFile(path.join(sampleFolder, 'yokai.json'), 'utf8')) as ExtensionManifest;
  manifest.main = 'extension.cjs';
  edit?.(manifest);
  await writeFile(path.join(folder, 'yokai.json'), JSON.stringify(manifest));
  await writeFile(path.join(folder, 'extension.cjs'), source);
  return folder;
}

async function waitFor(predicate: () => boolean) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (predicate()) return;
    await setTimeout(10);
  }
  assert.ok(predicate(), 'Expected condition to become true');
}

test('discovery rejects incompatible versions and non-namespaced or duplicate IDs', async (context) => {
  const old = await fixture(context);
  const file = path.join(old, 'yokai.json');
  const manifest = JSON.parse(await readFile(file, 'utf8')) as ExtensionManifest;
  await writeFile(file, JSON.stringify({ ...manifest, sdkVersion: 99 }));
  await assert.rejects(discover(old), { code: 'INVALID_MANIFEST' });

  const duplicate = await fixture(context, '', (manifest) => {
    manifest.contributes.views[0]!.id = IDs.command;
  });
  await assert.rejects(discover(duplicate), { code: 'INVALID_MANIFEST' });
  const foreign = await fixture(context, '', (manifest) => {
    manifest.contributes.commands[0]!.id = 'foreign.extension.command';
  });
  await assert.rejects(discover(foreign), { code: 'INVALID_MANIFEST' });
});

test('discovery rejects traversal and entry symlinks outside the selected folder', async (context) => {
  const traversal = await fixture(context, '', (manifest) => { manifest.main = '../extension.cjs'; });
  await assert.rejects(discover(traversal), { code: 'INVALID_MANIFEST' });
  const outside = await fixture(context);
  const linked = await fixture(context);
  await rm(path.join(linked, 'extension.cjs'));
  await symlink(path.join(outside, 'extension.cjs'), path.join(linked, 'extension.cjs'));
  await assert.rejects(discover(linked), { code: 'INVALID_MANIFEST' });
});

test('discovery and trust are lazy, and duplicate extension IDs are rejected', async (context) => {
  const { manager, children } = harness(context);
  const candidate = await discover(sampleFolder);
  assert.deepEqual(manager.snapshot().commands, []);
  manager.installTrusted(candidate);
  assert.equal(manager.snapshot().views[0]?.id, IDs.view);
  assert.equal(children.length, 0);
  assert.throws(() => manager.installTrusted(candidate), { code: 'DUPLICATE_ID' });
});

test('sample view, command and echo share one worker and validate tool input', async (context) => {
  const { manager, children } = harness(context);
  manager.installTrusted(await discover(sampleFolder));
  const [view, echo] = await Promise.all([manager.view(IDs.view), manager.tool(IDs.tool, { text: 'hello' })]);
  assert.deepEqual(echo, { echo: 'hello' });
  assert.deepEqual(view.blocks[0], { type: 'text', text: 'Greetings sent: 0' });
  assert.equal(children.length, 1);
  assert.notEqual(children[0]?.pid, process.pid);
  assert.deepEqual(await manager.command(IDs.command), { message: 'Hello from Yokai! Greeting 1.' });
  assert.deepEqual((await manager.view(IDs.view)).blocks[0], { type: 'text', text: 'Greetings sent: 1' });
  await assert.rejects(manager.tool(IDs.tool, { text: 1 }), { code: 'INVALID_INPUT' });
  await assert.rejects(manager.tool(IDs.tool, { text: 'hello', extra: true }), { code: 'INVALID_INPUT' });
  assert.match(manager.snapshot().extensions[0]?.logs[0] ?? '', /activated/);
});

test('tool output is schema-checked and undeclared view actions are rejected', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, `
    exports.activate = ({commands, tools, views}) => {
      commands.register('${IDs.command}', () => ({message: 'ready'}));
      tools.register('${IDs.tool}', () => ({echo: false}));
      views.register('${IDs.view}', () => ({blocks: [{type: 'command', commandId: 'other.extension.run', label: 'Run'}]}));
    };
  `);
  manager.installTrusted(await discover(folder));
  await assert.rejects(manager.tool(IDs.tool, { text: 'hello' }), { code: 'INVALID_OUTPUT' });
  await assert.rejects(manager.view(IDs.view), { code: 'INVALID_OUTPUT' });
  assert.equal(manager.snapshot().extensions[0]?.status, 'active');
});

test('unsupported asynchronous schemas fail activation before module execution', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, "throw new Error('Extension must not execute')", (manifest) => {
    manifest.contributes.tools[0]!.inputSchema = { $async: true, type: 'object' };
  });
  manager.installTrusted(await discover(folder));
  await assert.rejects(manager.tool(IDs.tool, {}), { code: 'INVALID_MANIFEST' });
  assert.equal(manager.snapshot().extensions[0]?.status, 'failed');
  assert.deepEqual(manager.snapshot().tools, []);
});

test('disabling during entry verification prevents activation', async (context) => {
  const { manager, children } = harness(context);
  manager.installTrusted(await discover(sampleFolder));
  const command = assert.rejects(manager.command(IDs.command), { code: 'CANCELLED' });
  const disable = manager.setEnabled(IDs.extension, false);
  await Promise.all([command, disable]);
  assert.equal(children.length, 0);
  assert.equal(manager.snapshot().extensions[0]?.status, 'disabled');
});

test('disable withdraws contributions immediately, cancels work, and deactivates and disposes', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, `
    let log;
    exports.activate = (ctx) => {
      log = ctx.log;
      ctx.commands.register('${IDs.command}', ({signal}) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {once: true});
        log('started');
      }));
      ctx.subscriptions.push({dispose: () => log('disposed')});
    };
    exports.deactivate = () => log('deactivated');
  `, (manifest) => { manifest.contributes.views = []; manifest.contributes.tools = []; });
  manager.installTrusted(await discover(folder));
  const inFlight = assert.rejects(manager.command(IDs.command), { code: 'CANCELLED' });
  await waitFor(() => manager.snapshot().extensions[0]?.logs.includes('started') === true);
  const stopping = manager.setEnabled(IDs.extension, false);
  assert.deepEqual(manager.snapshot().commands, []);
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });
  await Promise.all([inFlight, stopping]);
  assert.deepEqual(manager.snapshot().extensions[0]?.logs, ['started', 'deactivated', 'disposed']);
  assert.equal(manager.snapshot().extensions[0]?.status, 'disabled');
  await manager.setEnabled(IDs.extension, true);
  assert.equal(manager.snapshot().commands[0]?.id, IDs.command);
});

test('an invocation can be cancelled without disabling the host', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, `
    exports.activate = ({commands, log}) => {
      commands.register('${IDs.command}', ({signal}) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => { log('aborted'); reject(signal.reason); }, {once: true});
        log('started');
      }));
    };
  `, (manifest) => { manifest.contributes.views = []; manifest.contributes.tools = []; });
  manager.installTrusted(await discover(folder));
  const controller = new AbortController();
  const result = assert.rejects(manager.command(IDs.command, controller.signal), { code: 'CANCELLED' });
  await waitFor(() => manager.snapshot().extensions[0]?.logs.includes('started') === true);
  controller.abort();
  await result;
  await waitFor(() => manager.snapshot().extensions[0]?.logs.includes('aborted') === true);
  assert.equal(manager.snapshot().extensions[0]?.status, 'active');
});

test('a worker crash removes all its contributions and can be recovered by enabling it', async (context) => {
  const { manager, children } = harness(context);
  manager.installTrusted(await discover(sampleFolder));
  await manager.command(IDs.command);
  assert.ok(children[0]?.kill());
  await waitFor(() => manager.snapshot().extensions[0]?.status === 'failed');
  const snapshot = manager.snapshot();
  assert.deepEqual([snapshot.commands, snapshot.views, snapshot.tools], [[], [], []]);
  assert.equal(snapshot.extensions[0]?.error?.code, 'HOST_EXITED');
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });
  await manager.setEnabled(IDs.extension, true);
  assert.deepEqual(await manager.command(IDs.command), { message: 'Hello from Yokai! Greeting 1.' });
  assert.equal(children.length, 2);
});

test('malformed RPC and stalled workers are retired and reject pending operations', async () => {
  for (const expected of ['PROTOCOL', 'TIMEOUT']) {
    let receive: (value: unknown) => void = () => {};
    let killed = false;
    let failure: string | undefined;
    const host = new Supervisor({
      send: () => {},
      kill: () => { killed = true; },
      onExit: () => {},
      onMessage: (callback) => { receive = callback; },
    }, (error) => { failure = error.code; }, () => {});
    const command = assert.rejects(host.call({ op: 'command', contribution: IDs.command }, undefined, 25), { code: expected });
    if (expected === 'PROTOCOL') receive({ v: 99, id: 1, kind: 'result', value: null });
    await command;
    assert.equal(failure, expected);
    assert.equal(killed, true);
  }
});
