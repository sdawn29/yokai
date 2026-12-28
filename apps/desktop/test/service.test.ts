import assert from 'node:assert/strict';
import { execFileSync, fork, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
import type { TestContext } from 'node:test';
import { startExtensionHost } from '../src/extension/start-host';
import { Supervisor } from '../src/extension/supervisor';
import { attachHost, withDialog } from '../src/service/host';
import { answerHost, Pending, remoteHost } from '../src/shared/channel';
import { fromService, toService } from '../src/shared/service-messages';
import type { Host } from '../src/service/host';
import type { FromService } from '../src/shared/service-messages';
import { claudeCli, codexCli, cursorAcp, grokAcp, lmStudioConfig, ollamaConfig, setupConfig } from '../src/config/constants';
import { startService } from '../src/main/service-process';
import { lockProfile } from '../src/service/profile-lock';
import type { Actions, Result } from '@yokai/workbench-contract';

const question = { title: 'Delete?', details: [], confirm: 'Delete', danger: true };

/** A host whose questions stay open until the test answers them. */
function fakeHost() {
  const answers: ((value: unknown) => void)[] = [];
  const ask = () => new Promise<never>((resolve) => { answers.push(resolve as (value: unknown) => void); });
  const host: Host = {
    confirm: ask, chooseFolders: ask, chooseFile: ask,
    copyText: async () => {}, openLink: async () => {}, openFolder: async () => true,
    showInFolder: async () => {}, trash: async () => {}, notify: async () => true, appIcon: async () => undefined,
    browse: async () => ({ kind: 'ended' }),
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
    browse: answer({ kind: 'done' as const, slot: 'browser' as const, title: 'Read the page', text: 'Hello', image: { data: 'aGk=', mimeType: 'image/jpeg' as const } }),
  };
  const asked: { [K in keyof Host]: Parameters<Host[K]> } = {
    confirm: [trust],
    chooseFolders: [{ title: 'Folders', buttonLabel: 'Use', multiple: true, create: true }],
    chooseFile: [{ title: 'File', buttonLabel: 'Use', defaultPath: '/a' }],
    copyText: ['text'], openLink: ['https://example.com/'], openFolder: ['/a'], showInFolder: ['/a'], trash: ['/a'],
    notify: [{ title: 'Done', body: '', silent: true, onlyUnfocused: false }],
    appIcon: ['/a.app'],
    browse: [{ kind: 'act', sessionId: '7b0c1c1e-52c5-4d2f-9a0e-0c9f4a1f2b3c', provider: 'claude', action: { type: 'read', from: 0 }, sites: ['https://example.com'] }],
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
  // No answer is not a no, which would forget what was trusted before.
  for (const [result, code] of [[{ ok: true, value: 'yes' }, 'PROTOCOL'], [{ ok: false, error: cancelled }, 'CANCELLED'], ['unsent', 'INTERNAL']] as const) {
    await assert.rejects(reply(result).confirm(question), { name: 'YokaiError', code });
  }
  for (const value of [true, false]) assert.equal(await reply({ ok: true, value }).confirm(question), value);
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

type Match<K extends FromService['kind']> = Extract<FromService, { kind: K }>;

/** A temporary profile and the services a test starts on it. None of it outlives the test. */
async function serviceProfile(context: TestContext) {
  const profile = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-service-')));
  const ends: (() => Promise<unknown>)[] = [];
  context.after(async () => {
    await Promise.all(ends.map((end) => end()));
    await rm(profile, { recursive: true, force: true });
  });
  const launch = { profile, appFolder: process.cwd(), version: '9.8.7', electron: '1', chrome: '2', systemVersion: '3', helper: process.execPath };
  const missing = path.join(profile, 'missing');
  const env: Record<string, string> = {
    PATH: [path.join(profile, 'bin'), process.env.PATH].join(path.delimiter),
    HOME: profile, TMPDIR: profile, SHELL: '/bin/sh',
    [claudeCli.executableEnv]: missing, [codexCli.executableEnv]: missing,
    [cursorAcp.executableEnv]: missing, [grokAcp.executableEnv]: missing,
    [ollamaConfig.modelEnv]: '', [lmStudioConfig.modelEnv]: '', [setupConfig.checkEnv]: 'off',
  };

  function start(argument = JSON.stringify(launch)) {
    const child = fork(path.join(__dirname, '../src/service/entry.js'), [argument], {
      serialization: 'advanced',
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    });
    const exited = once(child, 'exit') as Promise<[number | null, NodeJS.Signals | null]>;
    ends.push(() => { child.kill('SIGKILL'); return exited; });
    // `next` leaves a listener for each message it waits through.
    child.setMaxListeners(0);
    const messages: FromService[] = [];
    child.on('message', (message) => { messages.push(fromService.parse(message)); });

    /** The first message of this kind that fits, whether or not it came already. */
    async function next<K extends FromService['kind']>(kind: K, fits: (message: Match<K>) => boolean = () => true) {
      for (;;) {
        const found = messages.find((message): message is Match<K> => message.kind === kind && fits(message as Match<K>));
        if (found) return found;
        // The channel closes after its last message, which can be later than the exit.
        assert.ok(child.connected, `The service ended before its ${kind} message`);
        await Promise.race([once(child, 'message'), once(child, 'disconnect')]);
      }
    }
    const send = (message: unknown) => { child.send(message as object, () => {}); };
    let last = 0;
    async function call<K extends keyof Actions>(action: K, args?: Actions[K]['args']) {
      const id = ++last;
      send({ kind: 'call', id, action, args });
      return (await next('result', (message) => message.id === id)).result as Result<Actions[K]['result']>;
    }
    async function value<K extends keyof Actions>(action: K, args?: Actions[K]['args']) {
      const result = await call(action, args);
      assert.ok(result.ok, JSON.stringify(result));
      return result.value;
    }
    return { child, messages, exited, next, send, call, value };
  }
  return { profile, launch, env, start };
}

test('the service runs with no Electron app', { timeout: 20_000 }, async (context) => {
  const service = (await serviceProfile(context)).start();
  const { state } = await service.next('ready');
  assert.equal(state.running, 0);
  assert.equal((await service.value('getAppInfo')).version, '9.8.7');
  service.send({ kind: 'shutdown' });
  assert.deepEqual(await service.exited, [0, null]);
});

test('a service that cannot start says so', { timeout: 20_000 }, async (context) => {
  const service = (await serviceProfile(context)).start('{}');
  assert.equal((await service.next('failed')).reason, 'start');
  assert.deepEqual(await service.exited, [1, null]);
});

test('a failed start logs what kind of error it was, and nothing private', { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  await mkdir(path.join(profile, 'logs'));
  // The lock cannot be made. The error's message names the file.
  await chmod(profile, 0o500);
  try {
    const service = start();
    assert.equal((await service.next('failed')).reason, 'start');
    assert.deepEqual(await service.exited, [1, null]);
  } finally {
    await chmod(profile, 0o700);
  }
  assert.match(await readFile(path.join(profile, 'logs', 'main.log'), 'utf8'), /^\S+ Yokai could not start \(Error EACCES\)\.\n$/);
});

test('a second service cannot use the same profile', { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  const service = start();
  await service.next('ready');
  assert.equal(lockProfile(profile, 200), undefined);
  assert.equal((await stat(path.join(profile, 'service.lock'))).mode & 0o777, 0o600);
  service.child.kill('SIGKILL');
  await service.exited;
  const lock = lockProfile(profile, 200);
  assert.ok(lock);
  lock.release();
});

type Service = ReturnType<Awaited<ReturnType<typeof serviceProfile>>['start']>;
const endings: [string, (service: Service) => void][] = [
  ['losing the desktop saves and exits', ({ child }) => { child.disconnect(); }],
  ['Ctrl-C saves and exits', ({ child }) => { child.kill('SIGINT'); }],
  ['Ctrl-C and a shutdown together save and exit', ({ child, send }) => { child.kill('SIGINT'); send({ kind: 'shutdown' }); }],
  ['a request to end saves and exits', ({ child }) => { child.kill('SIGTERM'); }],
];
for (const [name, end] of endings) {
  test(name, { timeout: 20_000 }, async (context) => {
    const { start } = await serviceProfile(context);
    const service = start();
    await service.next('ready');
    const id = await service.value('createAgentSession', { provider: 'mock' });
    end(service);
    assert.deepEqual(await service.exited, [0, null]);
    // Ended while it starts, the next one must leave the saved thread alone.
    const brief = start();
    brief.send({ kind: 'shutdown' });
    assert.deepEqual(await brief.exited, [0, null]);
    const after = start();
    assert.deepEqual((await after.value('agentSnapshot')).sessions.map((session) => session.id), [id]);
  });
}

test('ending the service is not an answer to its question', { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  const file = path.join(profile, 'trusted-extensions.json');
  // Trusted with other contents, so the service asks again. A no would forget it.
  const saved = { version: 1, extensions: [{
    id: 'yokai.gitlab', root: await realpath('../../extensions/gitlab'), hash: '0'.repeat(64), enabled: true,
  }] };
  await writeFile(file, JSON.stringify(saved));
  const service = start();
  service.send({ kind: 'attach' });
  assert.equal((await service.next('host')).method, 'confirm');
  service.send({ kind: 'shutdown' });
  assert.deepEqual(await service.exited, [0, null]);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), saved);
});

const failedToShow = { ok: false, error: { code: 'INTERNAL', message: 'The desktop could not do that' } } as const;

test('a question that fails to show forgets no trust', { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  const file = path.join(profile, 'trusted-extensions.json');
  // Trusted with other contents, so the service asks again. A no would forget it.
  const saved = JSON.stringify({ version: 1, extensions: [{
    id: 'yokai.gitlab', root: await realpath('../../extensions/gitlab'), hash: '0'.repeat(64), enabled: true,
  }] });
  await writeFile(file, saved);
  const service = start();
  service.send({ kind: 'attach' });
  const { id, method } = await service.next('host');
  assert.equal(method, 'confirm');
  service.send({ kind: 'host-result', id, result: failedToShow });
  // It is not loaded either.
  assert.deepEqual((await service.value('snapshot')).extensions, []);
  // Saves what is still being written.
  service.send({ kind: 'shutdown' });
  assert.deepEqual(await service.exited, [0, null]);
  assert.equal(await readFile(file, 'utf8'), saved);
});

test('a question that fails to show agrees to nothing, and the next one can be asked', { timeout: 20_000 }, async (context) => {
  const service = (await serviceProfile(context)).start();
  service.send({ kind: 'attach' });
  await service.value('setPreferences', { confirmQuit: false });
  const reset = service.call('resetPreferences');
  const first = await service.next('host');
  service.send({ kind: 'host-result', id: first.id, result: failedToShow });
  assert.deepEqual(await reset, failedToShow);
  assert.equal((await service.value('getPreferences')).confirmQuit, false);
  const again = service.value('resetPreferences');
  const { id } = await service.next('host', (message) => message.id !== first.id);
  service.send({ kind: 'host-result', id, result: { ok: true, value: false } });
  assert.equal(await again, null);
});

test('malformed messages are answered or ignored', { timeout: 20_000 }, async (context) => {
  const service = (await serviceProfile(context)).start();
  await service.next('ready');
  for (const message of ['x', { kind: 'other' }, { kind: 'call', id: -1 }, { kind: 'host-result', result: null }]) service.send(message);
  service.send({ kind: 'call', id: 900, action: 'constructor' });
  const { result } = await service.next('result', ({ id }) => id === 900);
  assert.equal(!result.ok && result.error.code, 'INVALID_REQUEST');

  service.send({ kind: 'attach' });
  const copied = service.call('copyDiagnostics');
  const { id, method } = await service.next('host');
  assert.equal(method, 'copyText');
  service.send({ kind: 'host-result', id, result: 'done' });
  const answer = await copied;
  assert.equal(!answer.ok && answer.error.code, 'PROTOCOL');
});

test('a service that cannot have the profile says so', { timeout: 30_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  const lock = lockProfile(profile, 200);
  assert.ok(lock);
  context.after(() => lock.release());
  const service = start();
  assert.equal((await service.next('failed')).reason, 'locked');
  assert.deepEqual(await service.exited, [1, null]);
});

test('a second window gets a host, and extensions are restored once', { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  // Trusted with other contents, so each time they are restored the service asks.
  await writeFile(path.join(profile, 'trusted-extensions.json'), JSON.stringify({ version: 1, extensions: [{
    id: 'yokai.gitlab', root: await realpath('../../extensions/gitlab'), hash: '0'.repeat(64), enabled: true,
  }] }));
  const service = start();
  service.send({ kind: 'attach' });
  await service.next('host', ({ method }) => method === 'confirm');
  service.send({ kind: 'detach' });
  const refused = await service.call('copyDiagnostics');
  assert.equal(!refused.ok && refused.error.code, 'FORBIDDEN');

  service.send({ kind: 'attach' });
  const copied = service.call('copyDiagnostics');
  const { id } = await service.next('host', ({ method }) => method === 'copyText');
  service.send({ kind: 'host-result', id, result: { ok: true, value: undefined } });
  assert.ok((await copied).ok);
  assert.equal(service.messages.filter((message) => message.kind === 'host' && message.method === 'confirm').length, 1);
});

/** A trusted project with two new files that are staged, and the request that discards them. */
async function stagedFiles(profile: string) {
  const [root, workbench] = [path.join(profile, 'source'), path.join(profile, 'workbench')];
  await Promise.all([root, workbench].map((folder) => mkdir(folder)));
  const git = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  execFileSync(git, ['init', '-q', root]);
  const names = ['one.txt', 'two.txt'];
  await Promise.all(names.map((name) => writeFile(path.join(root, name), 'new')));
  execFileSync(git, ['-C', root, 'add', '.']);
  const projectId = randomUUID();
  await writeFile(path.join(workbench, 'projects.json'), JSON.stringify({
    version: 2, projects: [{ id: projectId, name: 'Project', folders: [{ id: randomUUID(), root }] }],
  }));
  await writeFile(path.join(profile, 'trusted-folders.json'), JSON.stringify({ version: 1, folders: [root] }));
  const discard: Actions['runGitAction']['args'] = {
    scope: { kind: 'project', projectId }, folder: root,
    action: { type: 'discard', paths: names.map((name) => path.join(root, name)) }, requestId: randomUUID(),
  };
  return { git, root, names, discard };
}

for (const during of ['the Trash request', 'the Git command'] as const) {
  test(`quitting during ${during} of a discard loses no file`, { timeout: 20_000 }, async (context) => {
    const { profile, start } = await serviceProfile(context);
    const { git, root, names, discard } = await stagedFiles(profile);
    const [bin, bucket] = [path.join(profile, 'bin'), path.join(profile, 'trash')];
    await Promise.all([bin, bucket].map((folder) => mkdir(folder)));
    // Changes the index, then goes on until it is ended.
    const changed = path.join(profile, 'index-changed');
    await writeFile(path.join(bin, 'git'), `#!/bin/sh
case "$*" in *' rm --cached '*) '${git}' "$@"; touch '${changed}'; exec sleep 10;; esac
exec '${git}' "$@"
`, { mode: 0o700 });
    /** Files that are neither in the index nor in the Trash. */
    const lost = () => {
      const indexed = execFileSync(git, ['-C', root, 'ls-files'], { encoding: 'utf8' }).split('\n');
      return names.filter((name) => !indexed.includes(name) && !existsSync(path.join(bucket, name)));
    };

    const service = start();
    service.send({ kind: 'attach' });
    service.send({ kind: 'call', id: 900, action: 'runGitAction', args: discard });
    const isTrash = ({ method }: { method: string }) => method === 'trash';
    if (during === 'the Trash request') await service.next('host', isTrash);
    else {
      while (!existsSync(changed)) {
        const asked = service.messages.find((message) => message.kind === 'host' && isTrash(message));
        if (asked?.kind === 'host' && existsSync(asked.args[0] as string)) {
          await rename(asked.args[0] as string, path.join(bucket, path.basename(asked.args[0] as string)));
          service.send({ kind: 'host-result', id: asked.id, result: { ok: true, value: undefined } });
        }
        await delay(5, undefined, { signal: context.signal });
      }
    }
    assert.deepEqual(lost(), []);
    // What closing the only window sends.
    service.send({ kind: 'detach' });
    service.send({ kind: 'shutdown' });
    assert.deepEqual(await service.exited, [0, null]);
    assert.deepEqual(lost(), []);
    assert.equal(existsSync(path.join(root, 'two.txt')), true);
  });
}

test('a file the Trash refuses stays, and the reason is said', { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  const { git, root, names, discard } = await stagedFiles(profile);
  const service = start();
  service.send({ kind: 'attach' });
  const asked: number[] = [];
  for (const [error, expected] of [
    [{ code: 'INTERNAL', message: 'The desktop could not do that' },
      { code: 'INTERNAL', message: 'Could not move the file to the Trash. It was not discarded.' }],
    // A closed window and a cancellation keep their own words.
    [{ code: 'FORBIDDEN', message: 'Workbench is unavailable.' }, { code: 'FORBIDDEN', message: 'Workbench is unavailable.' }],
    [cancelled, cancelled],
  ]) {
    const result = service.call('runGitAction', { ...discard, requestId: randomUUID() });
    const { id } = await service.next('host', (message) => message.method === 'trash' && !asked.includes(message.id));
    asked.push(id);
    service.send({ kind: 'host-result', id, result: { ok: false, error } });
    assert.deepEqual(await result, { ok: false, error: expected });
    assert.deepEqual(execFileSync(git, ['-C', root, 'ls-files'], { encoding: 'utf8' }).trim().split('\n'), names);
    for (const name of names) assert.equal(existsSync(path.join(root, name)), true);
  }
});

test('an agent and a shell end when the service is killed', { timeout: 20_000 }, async (context) => {
  const { profile, env, start } = await serviceProfile(context);
  const [root, workbench] = [path.join(profile, 'source'), path.join(profile, 'workbench')];
  await Promise.all([root, workbench].map((folder) => mkdir(folder)));
  const codex = path.join(profile, 'codex-fixture.mjs');
  await copyFile(path.resolve('test/fixtures/codex-server.mjs'), codex);
  await chmod(codex, 0o700);
  await writeFile(path.join(profile, '.trusted'), '');
  env[codexCli.executableEnv] = codex;
  const projectId = randomUUID();
  await writeFile(path.join(workbench, 'projects.json'), JSON.stringify({
    version: 2, projects: [{ id: projectId, name: 'Project', folders: [{ id: randomUUID(), root }] }],
  }));
  await writeFile(path.join(profile, 'trusted-folders.json'), JSON.stringify({ version: 1, folders: [root] }));
  const service = start();
  service.send({ kind: 'attach' });
  const sessionId = await service.value('createAgentSession', { provider: 'codex', projectId, firstPrompt: 'pause' });
  assert.ok(sessionId);
  await service.value('openTerminal', { sessionId, slot: 'terminal', cols: 80, rows: 24 });
  const children = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter((match) => match !== null)
    .map(([, pid, parent, command]) => ({ pid: Number(pid), parent: Number(parent), command: command! }));
  const mine = () => children().filter(({ parent }) => parent === service.child.pid);
  while (!mine().some(({ command }) => command.includes(codex)) || !mine().some(({ command }) => command.startsWith('/bin/sh'))) {
    await delay(20, undefined, { signal: context.signal });
  }
  const pids = mine().map(({ pid }) => pid);
  const left = () => children().filter(({ pid }) => pids.includes(pid));
  context.after(() => { for (const { pid } of left()) process.kill(pid, 'SIGKILL'); });
  service.child.kill('SIGKILL');
  await service.exited;
  for (let waited = 0; waited < 5_000 && left().length; waited += 50) await delay(50);
  assert.deepEqual(left(), []);
});

/** The service as main runs it, with what main is told. */
async function mainService(context: TestContext) {
  const { profile, launch, env } = await serviceProfile(context);
  // Main starts the service in its own environment.
  const before = { ...process.env };
  Object.assign(process.env, env);
  context.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  });
  const told: string[] = [];
  const exits: unknown[] = [];
  const begin = () => {
    const service = startService(launch, {
      event: () => {}, state: () => { told.push('state'); }, ended: () => { told.push('ended'); },
      restarted: (exit) => { told.push('restarted'); exits.push(exit); },
      failed: (reason, exit) => { told.push(reason); exits.push(exit); },
    });
    context.after(() => service.stop());
    return service;
  };
  /** Waits until main was told this many things. */
  const until = async (count: number) => { while (told.length < count) await delay(20, undefined, { signal: context.signal }); };
  /** The one service this test process has. */
  const kill = (signal: NodeJS.Signals) => {
    const found = execFileSync('pgrep', ['-P', String(process.pid), '-f', profile], { encoding: 'utf8' }).trim().split('\n');
    assert.equal(found.length, 1);
    process.kill(Number(found[0]), signal);
  };
  return { profile, told, exits, begin, until, kill };
}

const stopped = { ok: false, error: { code: 'INTERNAL', message: 'Yokai’s service stopped.' } };

test('main restarts a crashed service, once a minute', { timeout: 30_000 }, async (context) => {
  context.mock.timers.enable({ apis: ['Date'] });
  const { told, exits, begin, until, kill } = await mainService(context);
  const service = begin();
  assert.equal((await service.ready).running, 0);
  assert.ok((await service.call('getAppInfo', undefined)).ok);

  // A question nobody answers, waited for by a call.
  const { host, answers } = fakeHost();
  service.attach(host);
  const waiting = service.call('resetPreferences', undefined);
  while (!answers.length) await delay(20, undefined, { signal: context.signal });
  kill('SIGKILL');
  assert.deepEqual(await waiting, stopped);
  while (told.at(-1) !== 'restarted') await delay(5, undefined, { signal: context.signal });
  // Asked before the new one is ready.
  assert.ok((await service.call('getAppInfo', undefined)).ok);
  assert.deepEqual(told, ['state', 'restarted', 'state']);

  context.mock.timers.tick(60_000);
  kill('SIGKILL');
  await until(5);
  assert.deepEqual(told.slice(3), ['restarted', 'state']);

  context.mock.timers.tick(59_999);
  kill('SIGKILL');
  await until(6);
  assert.equal(told[5], 'crashed');
  assert.deepEqual(exits, Array(3).fill({ code: null, signal: 'SIGKILL' }));
  assert.deepEqual(await service.call('getAppInfo', undefined), stopped);
  await service.stop();
});

test('main can stop a service it has just restarted', { timeout: 20_000 }, async (context) => {
  const { profile, told, begin, kill } = await mainService(context);
  const service = begin();
  await service.ready;
  kill('SIGKILL');
  while (told.at(-1) !== 'restarted') await delay(1, undefined, { signal: context.signal });
  await service.stop();
  assert.deepEqual(told.slice(0, 2), ['state', 'restarted']);
  assert.deepEqual(told.slice(2).filter((entry) => entry !== 'state'), []);
  assert.throws(() => execFileSync('pgrep', ['-P', String(process.pid), '-f', profile]), { status: 1 });
});

test('main ends a service that hangs while starting', { timeout: 20_000 }, async (context) => {
  const { profile, told, begin, kill } = await mainService(context);
  const setup = path.join(profile, 'hang.cjs');
  await writeFile(setup, 'for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);');
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  // Before the services are stopped, which needs a real timer if one still hangs.
  context.after(() => context.mock.timers.reset());
  // A signal's timer is not mocked, so a limit that never ends the service fails here instead of hanging.
  const settled = (call: Promise<unknown>) => Promise.race([call, once(AbortSignal.timeout(5_000), 'abort').then(() => 'too late')]);
  const pause = (call: Promise<unknown>) => Promise.race([call, setImmediate('waiting')]);

  const service = begin();
  await service.ready;
  // The limit is only for starting.
  context.mock.timers.tick(30_000);
  assert.ok((await service.call('getAppInfo', undefined)).ok);

  process.env.NODE_OPTIONS = `--require=${setup}`;
  const crashed = service.call('resetPreferences', undefined);
  kill('SIGKILL');
  await crashed;
  // Not `until`, whose timer is mocked here.
  const tell = async (count: number) => { while (told.length < count) await setImmediate(undefined, { signal: context.signal }); };
  await tell(2);
  const waiting = service.call('getAppInfo', undefined);
  context.mock.timers.tick(29_999);
  assert.equal(await pause(waiting), 'waiting');
  context.mock.timers.tick(1);
  assert.deepEqual(await settled(waiting), stopped);
  await tell(3);
  assert.deepEqual(told, ['state', 'restarted', 'crashed']);

  told.length = 0;
  const first = begin().call('getAppInfo', undefined);
  context.mock.timers.tick(30_000);
  assert.deepEqual(await settled(first), stopped);
  await tell(1);
  assert.deepEqual(told, ['start']);
});

test('main does not restart a service that was told to stop', { timeout: 20_000 }, async (context) => {
  const { told, begin, until, kill } = await mainService(context);
  const service = begin();
  await service.ready;
  kill('SIGINT');
  await until(2);
  assert.deepEqual(told, ['state', 'ended']);
});

test('main reports a service that ends before it is ready', { timeout: 20_000 }, async (context) => {
  const { told, begin, until, kill } = await mainService(context);
  const service = begin();
  const waiting = service.call('getAppInfo', undefined);
  kill('SIGKILL');
  assert.deepEqual(await waiting, stopped);
  await until(1);
  assert.deepEqual(told, ['start']);
});

test('main can stop a service that is starting', { timeout: 20_000 }, async (context) => {
  const { profile, told, begin } = await mainService(context);
  await begin().stop();
  assert.deepEqual(told.filter((entry) => entry !== 'state'), []);
  const lock = lockProfile(profile, 200);
  assert.ok(lock);
  lock.release();
});

test('main ends a service that does not stop', { timeout: 20_000 }, async (context) => {
  const { begin, kill } = await mainService(context);
  const service = begin();
  await service.ready;
  kill('SIGSTOP');
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const ended = service.stop();
  const early = await Promise.race([ended.then(() => 'ended'), setImmediate('waiting')]);
  assert.equal(early, 'waiting');
  context.mock.timers.tick(10_000);
  await ended;
});

test('main fails a call whose result is malformed', { timeout: 20_000 }, async (context) => {
  const { profile, begin } = await mainService(context);
  const setup = path.join(profile, 'malformed.cjs');
  await writeFile(setup, `const send = process.send;
process.send = (message, sent) => {
  if (message.kind !== 'result') return send.call(process, message, sent);
  send.call(process, { kind: 'result', result: message.result });
  return send.call(process, { ...message, result: 'secret' }, sent);
};`);
  process.env.NODE_OPTIONS = `--require=${setup}`;
  const result = await begin().call('getAppInfo', undefined);
  assert.equal(!result.ok && result.error.code, 'PROTOCOL');
});

test("the service drops Electron's variable", { timeout: 20_000 }, async (context) => {
  const { profile, start } = await serviceProfile(context);
  const [root, bin, workbench] = ['source', 'bin', 'workbench'].map((name) => path.join(profile, name)) as [string, string, string];
  await Promise.all([root, bin, workbench].map((folder) => mkdir(folder)));
  const [projectId, sessionId] = [randomUUID(), randomUUID()];
  await writeFile(path.join(workbench, 'projects.json'), JSON.stringify({
    version: 2, projects: [{ id: projectId, name: 'Project', folders: [{ id: randomUUID(), root }] }],
  }));
  await writeFile(path.join(workbench, 'threads.json'), JSON.stringify({
    version: 2, sessions: [{ id: sessionId, title: 'Thread', provider: 'mock', projectId, turns: [] }],
  }));
  // Terminals filter their environment themselves. Git, and so its hooks, gets the service's own.
  const seen = path.join(profile, 'git-saw');
  await writeFile(path.join(bin, 'git'), `#!/bin/sh\necho "[$ELECTRON_RUN_AS_NODE]" > '${seen}'\nexit 1\n`);
  await chmod(path.join(bin, 'git'), 0o700);

  const service = start();
  const terminal = { sessionId, slot: 'terminal' as const };
  await service.value('openTerminal', { ...terminal, cols: 80, rows: 24 });
  await service.value('writeTerminal', { ...terminal, data: 'echo [$ELECTRON_RUN_AS_NODE]\r' });
  await service.next('event', ({ name, payload }) => name === 'terminal' && /^\[\]/m.test((payload as { data?: string }).data ?? ''));
  await service.call('readRepositories', { scope: { kind: 'thread', sessionId }, requestId: randomUUID() });
  assert.equal(await readFile(seen, 'utf8'), '[]\n');
});

test('a legacy profile never activates third-party folders or transfers extension trust', { timeout: 20_000 }, async context => {
  const { profile, start } = await serviceProfile(context);
  const file = path.join(profile, 'trusted-extensions.json');
  const root = await realpath('../../test-fixtures/example');
  const saved = JSON.stringify({ version: 1, extensions: [
    { id: 'example.hello', root, hash: '0'.repeat(64), enabled: true },
    { id: 'yokai.gitlab', root, hash: '0'.repeat(64), enabled: true },
  ] });
  await writeFile(file, saved);
  for (let pass = 0; pass < 2; pass++) {
    const service = start();
    await service.next('ready');
    service.send({ kind: 'attach' });
    assert.deepEqual((await service.value('snapshot')).extensions, []);
    assert.deepEqual(await service.value('mcp', { action: 'list' }), { servers: [], found: [] });
    service.send({ kind: 'shutdown' });
    assert.deepEqual(await service.exited, [0, null]);
    assert.equal(service.messages.some(m => m.kind === 'host' && m.method === 'confirm'), false);
    assert.equal(await readFile(file, 'utf8'), saved);
  }
});
