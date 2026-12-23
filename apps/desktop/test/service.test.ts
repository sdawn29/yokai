import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { TestContext } from 'node:test';
import { startExtensionHost } from '../src/extension/start-host';
import { Supervisor } from '../src/extension/supervisor';
import { attachHost, withDialog } from '../src/service/host';
import type { Host } from '../src/service/host';

const question = { title: 'Delete?', details: [], confirm: 'Delete', danger: true };

/** A host whose questions stay open until the test answers them. */
function fakeHost() {
  const answers: ((value: unknown) => void)[] = [];
  const ask = () => new Promise<never>((resolve) => { answers.push(resolve as (value: unknown) => void); });
  const host: Host = {
    confirm: ask, chooseFolders: ask, chooseFile: ask,
    copyText: async () => {}, openLink: async () => {}, openFolder: async () => true,
    showInFolder: async () => {}, trash: async () => {}, notify: async () => true, appIcon: async () => undefined,
  };
  return { host, answers };
}

test('one dialog is open at a time', async (context) => {
  const { host, answers } = fakeHost();
  context.after(attachHost(host));
  const first = withDialog((open) => open.confirm(question));
  await assert.rejects(withDialog(async () => {}), { code: 'BUSY' });
  answers[0]!(true);
  assert.equal(await first, true);
  assert.equal(await withDialog(async () => 'next'), 'next');
});

test('no dialog opens without a host', async () => {
  await assert.rejects(withDialog(async () => {}), { code: 'FORBIDDEN' });
  attachHost(fakeHost().host)();
  await assert.rejects(withDialog(async () => {}), { code: 'FORBIDDEN' });
});

test('closing the window answers no', async () => {
  for (const [ask, no] of [
    [(host: Host) => host.confirm(question), false],
    [(host: Host) => host.chooseFolders({ title: 'Folders' }), undefined],
    [(host: Host) => host.chooseFile({ title: 'File', buttonLabel: 'Use' }), undefined],
  ] as const) {
    const { host, answers } = fakeHost();
    const detach = attachHost(host);
    let signal: AbortSignal | undefined;
    const answer = withDialog((open, closed) => {
      signal = closed;
      return ask(open) as Promise<unknown>;
    });
    detach();
    answers[0]!(true);
    assert.equal(await answer, no);
    assert.equal(signal?.aborted, true);
  }
});

/** A host process in its own folder, running `source` as the extension. It never outlives the test. */
async function extensionHost(context: TestContext, source: string, env: Record<string, string> = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-host-'));
  const entry = path.join(root, 'entry.cjs');
  await writeFile(entry, source);
  const transport = startExtensionHost(root, env);
  let exits = 0;
  const exited = new Promise<void>((resolve) => { transport.onExit(() => { exits++; resolve(); }); });
  context.after(async () => {
    transport.kill();
    await exited;
    await rm(root, { recursive: true, force: true });
  });
  const logs: string[] = [];
  const supervisor = new Supervisor(transport, () => {}, (message) => { logs.push(message); });
  const activate = () => supervisor.call({ op: 'activate', entry, manifest: {
    sdkVersion: 1, id: 'fixture.host', name: 'Host', version: '1.0.0', main: 'entry.cjs',
    contributes: { commands: [{ id: 'fixture.host.run', title: 'Run' }], views: [], tools: [] },
  } });
  return { transport, supervisor, activate, exited, exits: () => exits, logs };
}

const command = (body: string) => `exports.activate = (context) => {
  context.commands.register('fixture.host.run', async () => { ${body} });
};`;

test("an extension's environment holds no Electron variable", { timeout: 10_000 }, async (context) => {
  // Under plain Node the variable is given by hand, so that its removal is still checked.
  const host = await extensionHost(context, command(`return { message:
    (process.env.ELECTRON_RUN_AS_NODE ?? 'none') + ' ' + Object.keys(process.env).sort().join() };`),
    { ELECTRON_RUN_AS_NODE: '1', FIXTURE: 'x' });
  await host.activate();
  const result = await host.supervisor.call({ op: 'command', contribution: 'fixture.host.run' }) as { message: string };
  // macOS adds its text encoding to every process.
  assert.equal(result.message.replace(/,?__CF_USER_TEXT_ENCODING/, ''), 'none FIXTURE');
});

test('an extension that ignores a stop signal is ended', { timeout: 10_000 }, async (context) => {
  const host = await extensionHost(context, `exports.activate = (context) => {
    process.on('SIGTERM', () => {});
    context.commands.register('fixture.host.run', () => { context.log('looping'); setImmediate(() => { for (;;); }); });
  };`);
  await host.activate();
  void host.supervisor.call({ op: 'command', contribution: 'fixture.host.run' }).catch(() => {});
  while (!host.logs.length) await delay(10, undefined, { signal: context.signal });
  await delay(50);
  host.transport.kill();
  assert.equal(await Promise.race([host.exited.then(() => 'ended'), delay(2_000, 'running', { ref: false })]), 'ended');
});

test('a message to an ended extension does not throw', { timeout: 10_000 }, async (context) => {
  const host = await extensionHost(context, command('return { message: String(process.pid) };'));
  await host.activate();
  host.transport.kill();
  host.transport.send({ v: 1, id: 90, op: 'cancel' });
  await host.exited;
  host.transport.send({ v: 1, id: 91, op: 'cancel' });
  // A late failure to send would be an unhandled error event by now.
  await delay(100);
  assert.equal(host.exits(), 1);
});

test('an extension that cannot start counts as ended', { timeout: 10_000 }, async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-host-'));
  const transport = startExtensionHost(path.join(root, 'missing'), {});
  context.after(async () => {
    transport.kill();
    await rm(root, { recursive: true, force: true });
  });
  // Listening late, as the supervisor may, still hears of it.
  await delay(100);
  let exits = 0;
  transport.onExit(() => { exits++; });
  await delay(100);
  assert.equal(exits, 1);
  transport.send({ v: 1, id: 1, op: 'deactivate' });
});

test('a promise nobody awaits does not end its extension', { timeout: 10_000 }, async (context) => {
  const host = await extensionHost(context, command(`Promise.reject(new Error('unawaited'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { message: 'still here' };`));
  await host.activate();
  assert.deepEqual(await host.supervisor.call({ op: 'command', contribution: 'fixture.host.run' }), { message: 'still here' });
});

/** Signal 0 only asks whether the process is there. */
function isRunning(pid: number) {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

test('an extension that loops is ended when its parent dies', { timeout: 10_000 }, async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-host-'));
  const [entry, parentScript, pidFile] = ['entry.cjs', 'parent.cjs', 'pid'].map((name) => path.join(root, name)) as [string, string, string];
  await writeFile(entry, `exports.activate = () => {
    require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
    for (;;);
  };`);
  const activate = { v: 1, id: 1, op: 'activate', entry, manifest: {
    sdkVersion: 1, id: 'fixture.host', name: 'Host', version: '1.0.0', main: 'entry.cjs',
    contributes: { commands: [], views: [], tools: [] },
  } };
  await writeFile(parentScript, `require(${JSON.stringify(path.join(__dirname, '../src/extension/start-host.js'))})
    .startExtensionHost(${JSON.stringify(root)}, {}).send(${JSON.stringify(activate)});`);
  const parent = spawn(process.execPath, [parentScript], { stdio: 'ignore' });
  const readPid = async () => Number(await readFile(pidFile, 'utf8').catch(() => ''));
  context.after(async () => {
    parent.kill('SIGKILL');
    const pid = await readPid();
    if (pid && isRunning(pid)) process.kill(pid, 'SIGKILL');
    await rm(root, { recursive: true, force: true });
  });
  let pid: number;
  while (!(pid = await readPid())) await delay(20, undefined, { signal: context.signal });
  parent.kill('SIGKILL');
  const deadline = Date.now() + 3_000;
  while (isRunning(pid) && Date.now() < deadline) await delay(50, undefined, { signal: context.signal });
  assert.equal(isRunning(pid), false);
});
