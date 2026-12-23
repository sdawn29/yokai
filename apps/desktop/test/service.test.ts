import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { TestContext } from 'node:test';
import { startExtensionHost } from '../src/extension/start-host';
import { Supervisor } from '../src/extension/supervisor';
import { attachHost, withDialog } from '../src/service/host';
import { answerHost, Pending, remoteHost } from '../src/shared/channel';
import { fromService, toService } from '../src/shared/service-messages';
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

test('unknown and malformed messages are refused', () => {
  const host = { kind: 'host', id: 1, method: 'copyText', args: ['x'] };
  assert.equal(fromService.safeParse(host).success, true);
  for (const message of [
    { ...host, kind: 'other' }, { ...host, method: 'constructor' }, { ...host, id: 1.5 }, { ...host, extra: true },
    { kind: 'result', id: 1, result: { ok: true, value: 1, extra: true } },
    { kind: 'event', name: 'other', payload: null },
  ]) assert.equal(fromService.safeParse(message).success, false, JSON.stringify(message));

  const call = { kind: 'call', id: 1, action: 'snapshot', args: undefined };
  assert.equal(toService.safeParse(call).success, true);
  for (const message of [
    { ...call, kind: 'other' }, { ...call, action: 'constructor' }, { ...call, id: 1.5 }, { ...call, extra: true },
    { kind: 'attach', extra: true },
    { kind: 'host-result', id: 1, result: { ok: false, error: { code: 'NOPE', message: '' } } },
  ]) assert.equal(toService.safeParse(message).success, false, JSON.stringify(message));
});

const cancelled = { code: 'CANCELLED', message: 'Gone' } as const;

test('results reach their own request', async () => {
  const pending = new Pending();
  const ids: number[] = [];
  const first = pending.add((id) => { ids.push(id); });
  const second = pending.add((id) => { ids.push(id); });
  pending.settle(99, { ok: true, value: 'nobody' });
  pending.settle(ids[1]!, { ok: true, value: 'second' });
  pending.settle(ids[0]!, { ok: true, value: 'first' });
  assert.deepEqual(await Promise.all([first, second]), [{ ok: true, value: 'first' }, { ok: true, value: 'second' }]);
});

test('every waiting request fails when the channel ends', async () => {
  const pending = new Pending();
  const waiting = [pending.add(() => {}), pending.add(() => {})];
  pending.failAll(cancelled);
  let sent = false;
  waiting.push(pending.add(() => { sent = true; }));
  for (const result of await Promise.all(waiting)) assert.deepEqual(result, { ok: false, error: cancelled });
  assert.equal(sent, false);
});

test('a request that cannot be sent fails', async () => {
  const result = await new Pending().add(() => { throw new Error('closed'); });
  assert.equal(!result.ok && result.error.code, 'INTERNAL');
});

/** A remote host whose requests are answered by `host`, with both directions cloned and validated. */
function joined(host: Host) {
  const pending = new Pending();
  return remoteHost((message) => {
    const request = fromService.parse(structuredClone(message));
    if (request.kind !== 'host') throw new Error('Expected a host request');
    void answerHost(host, request).then((result) => {
      const reply = toService.parse(structuredClone({ kind: 'host-result', id: request.id, result }));
      if (reply.kind === 'host-result') pending.settle(reply.id, reply.result);
    });
  }, pending);
}

const trust = {
  title: 'Trust?', details: ['/a'], reason: 'New', notice: 'Unread', body: 'Body', confirm: 'Trust', danger: false,
  groups: [{ label: 'Runs', rows: [{ icon: 'hook' as const, title: 'Hook', note: '', file: '/a', runs: ['x'], open: true, isNew: true }] }],
};

test('each host method crosses the channel', async () => {
  const calls: unknown[][] = [];
  const answer = <T>(value: T) => async (...args: unknown[]) => { calls.push(args); return value; };
  const host: Host = {
    confirm: answer(true), chooseFolders: answer(['/a']), chooseFile: answer(undefined),
    copyText: answer(undefined), openLink: answer(undefined), openFolder: answer(false),
    showInFolder: answer(undefined), trash: answer(undefined), notify: answer(true), appIcon: answer('data:'),
  };
  const asked: { [K in keyof Host]: Parameters<Host[K]> } = {
    confirm: [trust],
    chooseFolders: [{ title: 'Folders', buttonLabel: 'Use', multiple: true, create: true }],
    chooseFile: [{ title: 'File', buttonLabel: 'Use', defaultPath: '/a' }],
    copyText: ['text'], openLink: ['https://example.com/'], openFolder: ['/a'], showInFolder: ['/a'], trash: ['/a'],
    notify: [{ title: 'Done', body: '', silent: true, onlyUnfocused: false }],
    appIcon: ['/a.app'],
  };
  const remote = joined(host);
  for (const [method, args] of Object.entries(asked)) {
    const name = method as keyof Host;
    const run = (target: Host) => (target[name] as (...values: unknown[]) => Promise<unknown>)(...args);
    assert.deepEqual(await run(remote), await run(host), method);
    assert.deepEqual(calls.at(-2), args, method);
  }
});

test('a host result of the wrong type is refused', async () => {
  const reply = (result: Parameters<Pending['settle']>[1] | 'unsent') => {
    const pending = new Pending();
    return remoteHost((message) => {
      if (result === 'unsent') throw new Error('closed');
      pending.settle((message as { id: number }).id, result);
    }, pending);
  };
  for (const result of [{ ok: true, value: 'yes' }, { ok: false, error: cancelled }, 'unsent'] as const) {
    assert.equal(await reply(result).confirm(question), false);
  }
  await assert.rejects(reply({ ok: true, value: 'yes' }).openFolder('/a'), { name: 'YokaiError', code: 'PROTOCOL' });
  await assert.rejects(reply({ ok: false, error: cancelled }).trash('/a'), { name: 'YokaiError', ...cancelled });
});

test('a failed host request is answered, not thrown', async () => {
  const { host } = fakeHost();
  let calls = 0;
  host.copyText = async () => { calls++; throw new Error('secret detail'); };
  const answer = (args: unknown[]) => answerHost(host, { kind: 'host', id: 1, method: 'copyText', args });
  for (const args of [[], [1], ['a', 'b']]) {
    const refused = await answer(args);
    assert.equal(!refused.ok && refused.error.code, 'INVALID_REQUEST');
  }
  assert.equal(calls, 0);
  const failed = await answer(['a']);
  assert.equal(!failed.ok && failed.error.code, 'INTERNAL');
  assert.doesNotMatch(JSON.stringify(failed), /secret/);
});

test('a large message crosses a real process', { timeout: 10_000 }, async (context) => {
  const child = fork(path.resolve('test/fixtures/echo.mjs'), [], { serialization: 'advanced' });
  context.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill('SIGKILL');
    await once(child, 'exit');
  });
  const call = { kind: 'call', id: 1, action: 'sendAgentPrompt', args: { text: 'a'.repeat(12 * 1024 * 1024) } };
  child.send(call);
  const [echoed] = await once(child, 'message', { signal: context.signal });
  assert.deepEqual(toService.parse(echoed), call);
});
