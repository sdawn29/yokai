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
import { findAgentExecutable } from '../src/agents/executable';
import { ProviderSetup } from '../src/setup/provider-setup';

// Fake installer: records how it was called and never reaches a package registry.
const fakeNpm = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const prefix = args[args.indexOf('--prefix') + 1];
const spec = args.at(-1);
fs.mkdirSync(prefix, { recursive: true });
fs.appendFileSync(path.join(prefix, 'npm.log'), JSON.stringify({ args, cwd: process.cwd(), keys: Object.keys(process.env) }) + '\\n');
if (fs.existsSync(path.join(prefix, '..', 'slow-install'))) setInterval(() => {}, 1000);
else if (fs.existsSync(path.join(prefix, '..', 'fail-install'))) {
  process.stderr.write('npm error code EACCES\\nnpm error token=do-not-show\\n');
  process.exit(243);
} else {
  const bin = path.join(prefix, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'codex'), '#!/bin/sh\\n', { mode: 0o755 });
}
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

async function prepare(context: TestContext, options: { npm?: boolean; ollama?: Handler } = {}) {
  const home = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-setup-')));
  context.after(() => rm(home, { recursive: true, force: true }));
  const tools = path.join(home, 'tools');
  await mkdir(tools);
  // PATH holds only this folder, so a real npm can never run from these tests.
  await symlink(process.execPath, path.join(tools, 'node'));
  if (options.npm !== false) {
    await writeFile(path.join(tools, 'npm'), fakeNpm);
    await chmod(path.join(tools, 'npm'), 0o755);
  }
  const unused = await localServer(context, (_request, response) => { response.statusCode = 500; response.end(); });
  const ollama = options.ollama ? await localServer(context, options.ollama) : unused;
  const installed: string[] = [];
  const bin = (name: string) => path.join(home, '.local', 'bin', name);
  const setup = new ProviderSetup({
    home,
    env: { PATH: tools, HOME: home, OPENAI_API_KEY: 'secret' },
    fallbackDirectories: [],
    executables: () => ({
      grok: Boolean(findAgentExecutable(bin('grok'))),
      codex: Boolean(findAgentExecutable(bin('codex'))),
      claude: Boolean(findAgentExecutable(bin('claude'))),
      cursor: Boolean(findAgentExecutable(bin('cursor-agent'))),
    }),
    ports: () => ({ ollama, lmstudio: unused }),
    onInstalled: async (id) => { installed.push(id); },
  });
  context.after(() => setup.dispose());
  const step = async (id: string) => (await setup.snapshot()).steps.find((entry) => entry.id === id);
  const calls = async () => (await readFile(path.join(home, '.local', 'npm.log'), 'utf8').catch(() => ''))
    .split('\n').filter(Boolean).map((line) => JSON.parse(line) as { args: string[]; cwd: string; keys: string[] });
  return { home, setup, installed, step, calls };
}

test('provider setup installs a pinned CLI into the user folder', async (context) => {
  const { home, setup, installed, step, calls } = await prepare(context);
  assert.equal((await step('codexCli'))?.state, 'missing');
  assert.equal((await step('codexCli'))?.install, true);
  assert.equal((await step('grokCli'))?.install, false);
  assert.equal((await step('codexLogin'))?.state, 'unchecked');

  assert.equal((await setup.install('codexCli')).installing?.id, 'codexCli');
  await setup.idle();

  const [call] = await calls();
  assert.deepEqual(call?.args, ['install', '--global', '--prefix', path.join(home, '.local'), '--no-audit', '--no-fund',
    '@openai/codex@0.177.1']);
  assert.equal(call?.cwd, home);
  assert.equal(call?.keys.includes('OPENAI_API_KEY'), false);
  assert.equal((await step('codexCli'))?.state, 'done');
  assert.deepEqual(installed, ['codexCli']);
  assert.equal((await setup.snapshot()).installing, undefined);
});

test('provider setup runs one install at a time and cancels it', async (context) => {
  const { home, setup, installed, calls } = await prepare(context);
  await writeFile(path.join(home, 'slow-install'), '');
  await setup.install('codexCli');
  while ((await calls()).length === 0) await setTimeout(20);
  await assert.rejects(setup.install('codexCli'), { code: 'BUSY' });

  const cancelled = await setup.cancel();

  assert.equal(cancelled.installing, undefined);
  assert.equal(cancelled.failure, undefined);
  assert.deepEqual(installed, []);
  await assert.rejects(access(path.join(home, '.local', 'bin', 'codex')));
});

test('provider setup reports the installer error code without its output', async (context) => {
  const { setup, home } = await prepare(context);
  await writeFile(path.join(home, 'fail-install'), '');
  await setup.install('codexCli');
  await setup.idle();
  const { failure } = await setup.snapshot();
  assert.equal(failure?.id, 'codexCli');
  assert.match(failure?.message ?? '', /EACCES/);
  assert.doesNotMatch(failure?.message ?? '', /do-not-show/);
});

test('provider setup requires npm and refuses steps it cannot install', async (context) => {
  const { setup, step } = await prepare(context, { npm: false });
  assert.equal((await step('codexCli'))?.install, false);
  await assert.rejects(setup.install('codexCli'), { code: 'NOT_FOUND' });
  await assert.rejects(setup.install('grokCli'), { code: 'FORBIDDEN' });
});

test('provider setup downloads the recommended Ollama model with progress', async (context) => {
  const models: { name: string; model: string }[] = [];
  let finish = () => {};
  let requested: unknown;
  const { setup, installed, step } = await prepare(context, {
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
  assert.equal((await step('ollamaApp'))?.state, 'done');
  assert.equal((await step('ollamaModel'))?.state, 'missing');

  await setup.install('ollamaModel');
  while ((await setup.snapshot()).installing?.percent !== 25) await setTimeout(20);
  finish();
  await setup.idle();

  assert.deepEqual(requested, { url: '/api/pull', body: { model: 'qwen3:4b', stream: true } });
  assert.equal((await step('ollamaModel'))?.state, 'done');
  assert.deepEqual(installed, ['ollamaModel']);
});

test('provider setup reports an Ollama download error', async (context) => {
  const { setup, installed } = await prepare(context, {
    ollama(request, response) {
      if (request.url === '/api/tags') return void response.end(JSON.stringify({ models: [] }));
      response.end(JSON.stringify({ error: 'pull model manifest: file does not exist' }) + '\n');
    },
  });
  await setup.install('ollamaModel');
  await setup.idle();
  assert.equal((await setup.snapshot()).failure?.id, 'ollamaModel');
  assert.deepEqual(installed, []);
});

test('provider setup offers Claude Code’s own CLI and sign-in, and no bridge to install', async (context) => {
  const { setup, home, step } = await prepare(context);
  const claude = (await setup.snapshot()).steps.filter(({ provider }) => provider === 'claude').map(({ id }) => id);
  assert.deepEqual(claude, ['claudeCli', 'claudeLogin']);
  assert.deepEqual([(await step('claudeCli'))?.state, (await step('claudeCli'))?.install], ['missing', false]);
  await mkdir(path.join(home, '.local', 'bin'), { recursive: true });
  await writeFile(path.join(home, '.local', 'bin', 'claude'), '#!/bin/sh\n', { mode: 0o755 });
  assert.equal((await step('claudeCli'))?.state, 'done');
});
