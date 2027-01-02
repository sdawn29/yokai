import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { externalAgentProvider } from '@yokai/workbench-contract';
import { probeAcp } from '../src/agents/acp-probe';
import { claudeOptions } from '../src/agents/claude-sdk';
import { codexRpc } from '../src/agents/codex-rpc';
import { launchCursor } from '../src/agents/cursor-adapter';
import { agentEnvironment } from '../src/agents/executable';
import { launchGrok } from '../src/agents/grok-adapter';
import { programPath, useLoginShell } from '../src/service/login-path';
import { ProviderSetup } from '../src/setup/provider-setup';

const bare = '/usr/bin:/bin';
/** Answers `initialize` as Codex and as an ACP agent do, and `--version`. */
const agent = `#!/usr/bin/env yokai-test-node
if (process.argv.includes('--version')) { console.log('codex-cli 1.2.3'); process.exit(); }
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method } = JSON.parse(line);
  if (method === 'initialize') console.log(JSON.stringify({ jsonrpc: '2.0', id, result: { userAgent: 'fake', protocolVersion: 1, agentCapabilities: {} } }));
});`;

/** An agent from npm on a Mac whose Node only the login shell knows, and Yokai opened from the Dock. */
async function fromDock(context: TestContext) {
  const home = await mkdtemp(path.join(tmpdir(), 'yokai-agent-path-'));
  const tools = path.join(home, 'tools');
  const executable = path.join(home, 'codex');
  await mkdir(tools);
  await writeFile(path.join(tools, 'yokai-test-node'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });
  await writeFile(executable, agent, { mode: 0o755 });
  const shell = path.join(home, 'shell');
  await writeFile(shell, `#!/bin/sh\nPATH="${tools}:$PATH"; export PATH; eval "$2"\n`, { mode: 0o755 });
  const own = process.env.PATH;
  process.env.PATH = bare;
  context.after(async () => { process.env.PATH = own; useLoginShell(undefined); await rm(home, { recursive: true, force: true }); });
  return { home, tools, executable, login: { SHELL: shell, PATH: bare } };
}

test('an agent that needs the login shell’s PATH starts when Yokai has a bare one', async (context) => {
  const { home, tools, executable, login } = await fromDock(context);
  const connect = async () => {
    const rpc = codexRpc(executable, home, new AbortController().signal, await agentEnvironment());
    try { await rpc.initialize(); } finally { rpc.close(); }
  };
  await assert.rejects(connect(), { code: 'HOST_EXITED' });

  useLoginShell(login);
  await connect();
  for (const launch of [launchGrok, launchCursor]) {
    assert.equal(await probeAcp({ name: 'Fake', signal: new AbortController().signal, launch: (env) => launch(env, executable, home), read: () => 'connected' }), 'connected');
  }
  assert.equal((await claudeOptions({ executable, workspace: home, additionalDirectories: [] })).env?.PATH, `${tools}:${bare}`);
});

test('provider setup reads the version of an agent that needs the login shell’s PATH', async (context) => {
  const { home, executable, login } = await fromDock(context);
  useLoginShell(login);
  const version = async (found?: () => Promise<string>) => {
    const setup = new ProviderSetup({
      home, env: { PATH: bare }, path: found, fallbackDirectories: [], ports: () => undefined, fetchText: async () => '', onChanged: async () => {},
      agents: () => Object.fromEntries(externalAgentProvider.options.map((provider) => [provider, { path: executable, enabled: true, custom: false, available: provider === 'codex' }])) as never,
    });
    try { return (await setup.snapshot()).providers.find(({ provider }) => provider === 'codex')!.version; } finally { setup.dispose(); }
  };
  assert.equal(await version(), undefined);
  assert.equal(await version(programPath), '1.2.3');
});
