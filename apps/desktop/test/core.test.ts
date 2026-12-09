import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import type { ExtensionManifest } from '@yokai/sdk';
import { agentSnapshotSchema } from '@yokai/workbench-contract';
import { cursorThread } from '../src/agents/cursor-adapter';
import { AgentSessions } from '../src/agents/sessions';
import { discover } from '../src/extension/discovery';
import { ExtensionManager } from '../src/extension/manager';
import { Supervisor } from '../src/extension/supervisor';
import { ProjectStore } from '../src/projects/project-store';

const sampleFolder = path.resolve('../../extensions/example');
const IDs = { extension: 'example.hello', command: 'example.hello.greet', view: 'example.hello.panel', tool: 'example.hello.echo' };

test('projects persist multiple folders, deduplicate aliases and remove only the registration', async (context) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-projects-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'work');
  const second = path.join(root, 'notes');
  const alias = path.join(root, 'alias');
  const file = path.join(root, 'profile', 'projects.json');
  const store = new ProjectStore(file);
  await Promise.all([mkdir(folder), mkdir(second)]);
  await symlink(folder, alias, 'dir');
  const [firstFolder] = await store.stage([folder], []);
  assert.ok(firstFolder);
  const sources = await store.stage([alias, second], [firstFolder.id]);
  assert.deepEqual(sources.map(({ name }) => name), ['work', 'notes']);
  assert.equal(sources[0]?.id, firstFolder.id);
  const ids = sources.map(({ id }) => id);
  await assert.rejects(store.add('Invalid', [randomUUID()]), { code: 'NOT_FOUND' });
  const project = await store.add('My project', ids);
  await assert.rejects(store.add('Replay', ids), { code: 'NOT_FOUND' });
  const reopened = new ProjectStore(file);
  assert.deepEqual(await reopened.list(), [project]);
  assert.equal(project.name, 'My project');
  assert.equal(await reopened.workspace(project.id), folder);
  assert.equal(await reopened.workspace(project.id, sources[1]?.id), second);
  await assert.rejects(reopened.workspace(project.id, randomUUID()), { code: 'NOT_FOUND' });

  const moved = path.join(root, 'moved');
  await rename(folder, moved);
  await symlink(moved, folder, 'dir');
  await assert.rejects(reopened.workspace(project.id), { code: 'FORBIDDEN' });
  await reopened.remove(project.id);
  assert.deepEqual(await store.list(), []);
  assert.equal(await realpath(folder), moved);
  assert.equal(await realpath(second), second);
});

test('legacy projects keep their IDs and folders after a version 2 save', async (context) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-projects-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'projects.json');
  const id = randomUUID();
  await writeFile(file, JSON.stringify({ version: 1, projects: [{ id, root }] }));
  const store = new ProjectStore(file);
  const [legacy] = await store.list();
  assert.equal(legacy?.name, path.basename(root));
  assert.equal(legacy?.folders[0]?.id, id);
  assert.equal(await store.workspace(id), root);
  const picked = await store.stage([root], []);
  await store.add('Another project', picked.map((folder) => folder.id));
  assert.deepEqual((await new ProjectStore(file).list())[0], legacy);
  assert.match(await readFile(file, 'utf8'), /"version":2/);
});

test('malformed project metadata is preserved when reads and edits fail', async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-projects-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'projects.json');
  const invalid = '{"version":3,"projects":[]}';
  await writeFile(file, invalid);
  const store = new ProjectStore(file);
  await assert.rejects(store.list(), { code: 'INVALID_OUTPUT' });
  const picked = await store.stage([root], []);
  await assert.rejects(store.add('Project', picked.map(({ id }) => id)), { code: 'INVALID_OUTPUT' });
  assert.equal(await readFile(file, 'utf8'), invalid);
});

test('agent decisions bind to one turn, and stopping clears the pending approval', async (context) => {
  const sessions = new AgentSessions(() => ({
    async run(_, { requestApproval, emitText }) {
      emitText(await requestApproval('Simulated check'));
    },
    close() {},
  }), (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  const prompt = { sessionId, prompt: 'Check the workspace', scenario: 'approval' } as const;
  const latest = () => sessions.snapshot().sessions[0]?.turns.at(-1);

  sessions.send(prompt);
  const turn = latest();
  assert.ok(turn?.approval);
  const decision = { sessionId, turnId: turn.id, approvalId: turn.approval.id, approve: true };
  assert.throws(() => sessions.send(prompt), { code: 'BUSY' });
  assert.throws(() => sessions.answer({ ...decision, approvalId: randomUUID() }), { code: 'NOT_FOUND' });
  sessions.answer(decision);
  assert.throws(() => sessions.answer(decision), { code: 'NOT_FOUND' });
  await waitFor(() => latest()?.status === 'completed');

  sessions.send(prompt);
  const next = latest();
  assert.ok(next?.approval);
  sessions.stop({ sessionId, turnId: turn.id });
  assert.equal(latest()?.approval?.status, 'pending');
  assert.throws(() => sessions.answer(decision), { code: 'NOT_FOUND' });
  sessions.stop({ sessionId, turnId: next.id });
  await waitFor(() => latest()?.status === 'stopped');
  assert.equal(latest()?.approval?.status, 'cancelled');
});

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

test('Cursor ACP negotiates, reuses the remote session, scopes approvals, cancels and handles disconnect', async (context) => {
  const launches: Promise<unknown>[] = [];
  const workspace = process.cwd();
  const adapter = cursorThread(workspace, () => {
    const child = spawn(process.execPath, [path.join(workspace, 'test/fixtures/cursor-acp.mjs')], {
      cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'],
    });
    launches.push(once(child, 'close'));
    return child;
  });
  context.after(async () => {
    adapter.close();
    await Promise.all(launches);
  });

  let response = '';
  let requestCount = 0;
  const controller = new AbortController();
  const run = (prompt: string, signal = new AbortController().signal, decision: 'approved' | 'denied' = 'approved') =>
    adapter.run({ prompt, scenario: 'reply' }, {
      signal,
      emitText: (chunk) => { response += chunk; },
      requestApproval: async (title, details) => {
        requestCount++;
        assert.equal(title, 'Preview the sample');
        assert.match(details ?? '', /sample\.txt/);
        return decision;
      },
    });

  await run('hello');
  assert.equal(response, 'Cursor turn 1. Reply received.');
  await run('approve');
  assert.match(response, /Cursor turn 2. Permission outcome: once/);
  await run('approve', undefined, 'denied');
  assert.match(response, /Cursor turn 3. Permission outcome: deny/);
  await run('missing details');
  assert.match(response, /Cursor turn 4. Permission outcome: deny/);
  assert.equal(requestCount, 2);

  const stopped = run('stop', controller.signal);
  await waitFor(() => response.includes('Cursor turn 5.'));
  controller.abort();
  await assert.rejects(stopped, { code: 'CANCELLED' });
  await run('hello');
  assert.match(response, /Cursor turn 6. Reply received./);
  await assert.rejects(run('disconnect'), { code: 'HOST_EXITED' });
  await assert.rejects(run('try again'), { code: 'HOST_EXITED' });
  assert.equal(launches.length, 1);
});

test('Cursor ACP retires a child that ignores cancellation', { timeout: 10_000 }, async (context) => {
  const workspace = process.cwd();
  const adapter = cursorThread(workspace, () => spawn(process.execPath, [path.join(workspace, 'test/fixtures/cursor-acp.mjs')], {
    cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'],
  }));
  context.after(() => adapter.close());
  const controller = new AbortController();
  const input = { prompt: 'ignore stop', scenario: 'reply' } as const;
  const turn = adapter.run(input, {
    signal: controller.signal,
    emitText: () => controller.abort(),
    requestApproval: async () => 'denied',
  });
  await assert.rejects(turn, { code: 'HOST_EXITED' });
  await assert.rejects(adapter.run(input, {
    signal: new AbortController().signal,
    emitText: () => {},
    requestApproval: async () => 'denied',
  }), { code: 'HOST_EXITED' });
});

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
