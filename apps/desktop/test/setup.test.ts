import assert from 'node:assert/strict';
import { once } from 'node:events';
import { access, chmod, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import type { ExternalAgentProvider, ProviderId } from '@yokai/workbench-contract';
import { findAgentExecutable } from '../src/agents/executable';
import { externalProviderConfig, setupConfig } from '../src/config/constants';
import { isNewer, ProviderSetup } from '../src/setup/provider-setup';

const providers = ['grok', 'codex', 'claude', 'cursor'] as const;

// A fake agent. Its state is in files under its own HOME, so the tests can change what it says.
const fakeAgent = `#!/bin/sh
state="$HOME/state"
name=$(basename "$0")
echo "$name $*" >> "$state/calls.log"
env | cut -d= -f1 >> "$state/env.log"
case "$*" in
  --version) echo "$name $(cat "$state/$name.version" 2>/dev/null || echo 1.0.0) (abc)" ;;
  "auth status") if [ -f "$state/signed-in" ]; then echo '{"loggedIn":true,"email":"person@example.test"}'; else echo '{"loggedIn":false}'; exit 1; fi ;;
  "login status") if [ -f "$state/signed-in" ]; then echo 'Logged in'; else echo 'Not logged in' >&2; exit 1; fi ;;
  *login*) [ -f "$state/slow" ] && sleep 30; [ -f "$state/fail" ] && exit 2; : > "$state/signed-in" ;;
  update) [ -f "$state/fail" ] && { echo 'token=do-not-show' >&2; exit 3; }; [ -f "$state/stuck" ] || echo 2.0.0 > "$state/$name.version" ;;
  *) echo 'unexpected' >&2; exit 64 ;;
esac
`;

// A fake curl: it prints a local script in place of the vendor's, and records the address asked for.
const fakeCurl = `#!/bin/sh
for arg in "$@"; do case "$arg" in https://*) echo "$arg" >> "$HOME/state/curl.log" ;; esac; done
[ -f "$HOME/state/offline" ] && exit 22
cat "$HOME/state/installer.sh"
`;

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

async function localServer(context: TestContext, handler: Handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

async function prepare(context: TestContext, options: { ollama?: Handler; installed?: ExternalAgentProvider[]; custom?: boolean } = {}) {
  const home = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-setup-')));
  context.after(() => rm(home, { recursive: true, force: true }));
  const tools = path.join(home, 'tools');
  const state = path.join(home, 'state');
  await mkdir(tools);
  await mkdir(state);
  // The fake curl comes first on PATH, so a real download can never run from these tests.
  await writeFile(path.join(tools, 'curl'), fakeCurl, { mode: 0o755 });
  await symlink('/bin/bash', path.join(tools, 'bash'));
  await symlink('/bin/sh', path.join(tools, 'sh'));
  const executable = (provider: ExternalAgentProvider) => path.join(home, ...externalProviderConfig[provider].defaultExecutable);
  const add = async (provider: ExternalAgentProvider) => {
    await mkdir(path.dirname(executable(provider)), { recursive: true });
    await writeFile(executable(provider), fakeAgent);
    await chmod(executable(provider), 0o755);
  };
  for (const provider of options.installed ?? []) await add(provider);
  const unused = await localServer(context, (_request, response) => { response.statusCode = 500; response.end(); });
  const ollama = options.ollama ? await localServer(context, options.ollama) : unused;
  const changed: string[] = [];
  const releases: Record<string, string> = {
    [setupConfig.agents.claude.latest]: '2.0.0\n',
    [setupConfig.agents.codex.latest]: JSON.stringify({ tag_name: 'rust-v2.0.0' }),
    [setupConfig.agents.grok.latest]: '2.0.0',
    [setupConfig.agents.cursor.latest]: 'URL="https://downloads.cursor.com/lab/2026.02.01-bbbbbbb/darwin/arm64/x.tar.gz"',
  };
  const setup = new ProviderSetup({
    home,
    env: { PATH: tools, HOME: home, OPENAI_API_KEY: 'secret', ANTHROPIC_API_KEY: 'secret' },
    fallbackDirectories: [],
    agents: () => Object.fromEntries(providers.map((provider) => [provider, {
      path: executable(provider), enabled: true, custom: options.custom ?? false,
      available: Boolean(findAgentExecutable(executable(provider))),
    }])) as ReturnType<ConstructorParameters<typeof ProviderSetup>[0]['agents']>,
    ports: () => ({ ollama, lmstudio: unused }),
    fetchText: async (url) => releases[url] ?? '',
    onChanged: async (provider: ProviderId, kind) => { changed.push(`${provider} ${kind}`); },
  });
  context.after(() => setup.dispose());
  const flag = (name: string, value = '') => writeFile(path.join(state, name), value);
  const lines = async (name: string) => (await readFile(path.join(state, name), 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const snapshotOf = async (provider: ProviderId) => (await setup.snapshot()).providers.find((entry) => entry.provider === provider)!;
  return { home, setup, changed, state: snapshotOf, flag, lines, add, executable };
}

// What the fake vendor script does: it writes the agent where the real installer would.
const installer = (target: string) => `mkdir -p "$HOME/${path.dirname(target)}"
printf '#!/bin/sh\\necho 1.0.0\\n' > "$HOME/${target}"
chmod +x "$HOME/${target}"
`;

test('provider setup runs the vendor script and starts using the agent', async (context) => {
  const { setup, changed, state, flag, lines } = await prepare(context);
  await flag('installer.sh', installer('.local/bin/codex'));
  assert.equal((await state('codex')).installed, false);
  assert.equal((await state('codex')).installCommand, 'curl -fsSL https://chatgpt.com/codex/install.sh | sh');

  assert.equal((await setup.install('codex')).job?.kind, 'install');
  await setup.idle();

  assert.deepEqual(await lines('curl.log'), ['https://chatgpt.com/codex/install.sh']);
  assert.equal((await state('codex')).installed, true);
  assert.deepEqual(changed, ['codex install']);
  assert.deepEqual((await setup.snapshot()).failures, []);
});

test('provider setup reports a download that fails and a script that installs nothing', async (context) => {
  const { setup, changed, flag } = await prepare(context);
  await flag('offline');
  await setup.install('claude');
  await setup.idle();
  assert.match((await setup.snapshot()).failures[0]?.message ?? '', /exit 22/);

  assert.deepEqual(changed, []);
});

test('provider setup reports a script that finishes without the agent', async (context) => {
  const { setup, flag } = await prepare(context);
  await flag('installer.sh', 'echo token=do-not-show >&2\n');
  await setup.install('grok');
  await setup.idle();
  const [failure] = (await setup.snapshot()).failures;
  assert.match(failure?.message ?? '', /without creating ~\/\.grok\/bin\/grok/);
  assert.doesNotMatch(failure?.message ?? '', /do-not-show/);
});

test('provider setup runs one job at a time and cancels the whole script', async (context) => {
  const { home, setup, changed, flag, lines } = await prepare(context);
  await flag('installer.sh', 'echo started >> "$HOME/state/started"\nsleep 30\n' + installer('.local/bin/claude'));
  await setup.install('claude');
  while ((await lines('started')).length === 0) await setTimeout(20);
  await assert.rejects(setup.install('codex'), { code: 'BUSY' });

  const cancelled = await setup.cancel();

  assert.equal(cancelled.job, undefined);
  assert.deepEqual(cancelled.failures, []);
  assert.deepEqual(changed, []);
  await assert.rejects(access(path.join(home, '.local', 'bin', 'claude')));
});

test('provider setup reads sign-in without keeping account details, and signs in', async (context) => {
  const { setup, state, lines } = await prepare(context, { installed: ['claude', 'codex'] });
  assert.deepEqual([(await state('claude')).signIn, (await state('codex')).signIn], ['out', 'out']);
  assert.equal((await state('claude')).version, '1.0.0');

  await setup.signIn('claude');
  await setup.idle();

  assert.equal((await state('claude')).signIn, 'in');
  assert.doesNotMatch(JSON.stringify(await setup.snapshot()), /person@example/);
  assert.ok((await lines('calls.log')).includes('claude auth login'));
  const keys = await lines('env.log');
  assert.equal(keys.includes('OPENAI_API_KEY') || keys.includes('ANTHROPIC_API_KEY'), false);
});

test('provider setup cancels a sign-in that is waiting for the browser', async (context) => {
  const { setup, flag, lines } = await prepare(context, { installed: ['codex'] });
  await flag('slow');
  await setup.signIn('codex');
  while (!(await lines('calls.log')).includes('codex login')) await setTimeout(20);
  const cancelled = await setup.cancel();
  assert.equal(cancelled.job, undefined);
  assert.deepEqual(cancelled.failures, []);
});

test('provider setup finds updates and runs each agent’s updater in turn', async (context) => {
  const { setup, changed, state, lines } = await prepare(context, { installed: ['claude', 'codex'] });
  assert.deepEqual(setup.updates().updates, []);
  await setup.check();
  assert.deepEqual(setup.updates().updates.map(({ provider, version, latest, command }) => [provider, version, latest, command]),
    [['codex', '1.0.0', '2.0.0', 'codex update'], ['claude', '1.0.0', '2.0.0', 'claude update']]);
  assert.equal((await setup.snapshot()).checkFailed, false);

  await setup.update(['codex', 'claude']);
  await setup.idle();

  assert.deepEqual((await lines('calls.log')).filter((line) => line.endsWith(' update')), ['codex update', 'claude update']);
  assert.equal((await state('codex')).version, '2.0.0');
  assert.deepEqual(setup.updates().updates, []);
  assert.deepEqual(changed, ['codex update', 'claude update']);
});

test('provider setup reports an updater that fails or changes nothing', async (context) => {
  const { setup, flag } = await prepare(context, { installed: ['claude'] });
  await setup.check();
  for (const name of ['stuck', 'fail']) {
    await flag(name);
    await setup.update(['claude']);
    await setup.idle();
    const [failure] = (await setup.snapshot()).failures;
    assert.match(failure?.message ?? '', /still on 1\.0\.0/);
    assert.doesNotMatch(failure?.message ?? '', /do-not-show/);
  }
});

test('provider setup does not update a chosen executable', async (context) => {
  const { setup, state } = await prepare(context, { installed: ['claude'], custom: true });
  await setup.check();
  assert.equal((await state('claude')).updatable, false);
  assert.deepEqual(setup.updates().updates, []);
});

test('provider versions compare by release', () => {
  assert.equal(isNewer('codex', '0.178.0', '0.177.1'), true);
  assert.equal(isNewer('codex', '0.178.0', '0.179.0-alpha.1'), false);
  assert.equal(isNewer('cursor', '2026.12.15-99da7c2', '2026.12.15-99da7c2'), false);
  assert.equal(isNewer('cursor', '2026.12.15-99da7c2', '2026.12.20-aaaaaaa'), false);
  assert.equal(isNewer('cursor', '2026.12.20-aaaaaaa', '2026.12.15-99da7c2'), true);
});

test('provider setup downloads the recommended Ollama model with progress', async (context) => {
  const models: { name: string; model: string }[] = [];
  let finish = () => {};
  let requested: unknown;
  const { setup, changed, state } = await prepare(context, {
    ollama(request, response) {
      if (request.url === '/api/tags') return void response.end(JSON.stringify({ models }));
      const chunks: Buffer[] = [];
      request.on('data', (part: Buffer) => chunks.push(part));
      request.on('end', () => {
        requested = { url: request.url, body: JSON.parse(Buffer.concat(chunks).toString()) as unknown };
        response.write(JSON.stringify({ status: 'pulling', total: 200, completed: 50 }) + '\n');
        finish = () => {
          models.push({ name: 'qwen3:4b', model: 'qwen3:4b' });
          response.end(JSON.stringify({ status: 'success' }) + '\n');
        };
      });
    },
  });
  assert.equal((await state('ollama')).installed, true);
  assert.equal((await state('ollama')).recommendedModel, 'missing');

  await setup.installModel();
  while ((await setup.snapshot()).job?.percent !== 25) await setTimeout(20);
  finish();
  await setup.idle();

  assert.deepEqual(requested, { url: '/api/pull', body: { model: 'qwen3:4b', stream: true } });
  assert.equal((await state('ollama')).recommendedModel, 'ready');
  assert.deepEqual(changed, ['ollama model']);
});

test('provider setup reports an Ollama download error', async (context) => {
  const { setup, changed } = await prepare(context, {
    ollama(request, response) {
      if (request.url === '/api/tags') return void response.end(JSON.stringify({ models: [] }));
      response.end(JSON.stringify({ error: 'pull model manifest: file does not exist' }) + '\n');
    },
  });
  await setup.installModel();
  await setup.idle();
  assert.equal((await setup.snapshot()).failures[0]?.provider, 'ollama');
  assert.deepEqual(changed, []);
});
