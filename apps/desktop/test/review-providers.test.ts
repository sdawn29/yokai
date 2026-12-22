import assert from 'node:assert/strict';
import { chmod, copyFile, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentThread } from '../src/agents/adapter';
import { claudeAgent } from '../src/agents/claude-adapter';
import { codexAgent } from '../src/agents/codex-adapter';
import { cursorAgent } from '../src/agents/cursor-adapter';
import { externalText } from '../src/agents/external-text';
import { grokAgent } from '../src/agents/grok-adapter';
import { fakeClaudeSdk } from './fixtures/claude-sdk';

async function fixture(context: TestContext, name: string) {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-providers-test-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const executable = path.join(workspace, name);
  await copyFile(path.resolve('test/fixtures', name), executable);
  await chmod(executable, 0o700);
  return { workspace, executable };
}

/** The delays asked of the clock, to see how long a turn is given. */
function clock(context: TestContext) {
  const asked: unknown[] = [];
  const real = globalThis.setTimeout;
  context.mock.method(globalThis, 'setTimeout', ((...args: Parameters<typeof setTimeout>) => { asked.push(args[1]); return real(...args); }) as typeof setTimeout);
  return { given: () => asked.includes(600_000) && !asked.includes(180_000) };
}

async function ask(context: TestContext, thread: AgentThread, prompt: string) {
  context.after(() => thread.close());
  let text = '';
  await thread.run({ prompt, scenario: 'reply' }, {
    signal: AbortSignal.timeout(20_000), requestApproval: async () => 'denied', emitText: (chunk) => { text += chunk; },
  });
  return text;
}

test('Claude reviews with read tools only, no settings, no hooks and no MCP', async (context) => {
  const time = clock(context);
  const sdk = fakeClaudeSdk();
  const thread = claudeAgent('/opt/claude', '/work', [], () => {}, undefined, undefined, undefined, 'review', sdk.load);
  context.after(() => thread.close());
  void ask(context, thread, 'Review').catch(() => {});
  while (!sdk.queries[0]) await sleep(5);
  for (let i = 0; i < 100 && !time.given(); i++) await sleep(5);
  assert.ok(time.given(), 'a review turn gets the review time');
  const { options } = sdk.queries[0];
  assert.deepEqual(options.tools, ['Read', 'Grep', 'Glob']);
  assert.deepEqual(options.disallowedTools, ['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch']);
  assert.equal(options.allowedTools, undefined);
  assert.equal(options.permissionMode, 'dontAsk');
  assert.deepEqual(options.settingSources, []);
  assert.equal(options.strictMcpConfig, true);
  assert.equal(options.persistSession, false);
  assert.equal(options.mcpServers, undefined);
  assert.deepEqual(options.settings, { disableAllHooks: true, permissions: { blockReadsOutsideWorkingDirectories: true } });
});

test('Codex reviews in its read-only sandbox with the person’s MCP servers, apps and plugins off', async (context) => {
  const time = clock(context);
  const { workspace, executable } = await fixture(context, 'codex-server.mjs');
  const thread = codexAgent(executable, workspace, [], () => {}, undefined, undefined, undefined, true, false, true);
  const seen = JSON.parse(await ask(context, thread, 'review launch')) as Record<string, unknown>;
  assert.deepEqual(seen.config, { mcp_servers: { mine: { enabled: false }, other: { enabled: false } }, features: { apps: false, plugins: false }, web_search: 'disabled' });
  assert.deepEqual(seen.sandbox, { type: 'readOnly', networkAccess: false });
  assert.equal(seen.developer, null);
  assert.ok(time.given());
});

test('Grok Build reviews in its smallest sandbox, asking nothing, without folder trust', async (context) => {
  const time = clock(context);
  const { workspace, executable } = await fixture(context, 'grok-acp.mjs');
  const thread = grokAgent(executable, workspace, [], () => {}, undefined, undefined, undefined, true, true);
  const argv = JSON.parse((await ask(context, thread, 'argv')).replace(/^[^[]*/, '')) as string[];
  assert.ok(!argv.includes('--trust'));
  assert.deepEqual(argv.slice(argv.indexOf('--sandbox'), argv.indexOf('agent')), ['--sandbox', 'minimal', '--permission-mode', 'dontAsk']);
  assert.ok(time.given());
});

test('a review over ACP carries its prompt alone, with nothing asking for Markdown', async (context) => {
  const { workspace, executable } = await fixture(context, 'grok-acp.mjs');
  const thread = grokAgent(executable, workspace, [], () => {}, undefined, undefined, undefined, false, true);
  assert.doesNotMatch(await ask(context, thread, 'context check'), /yokai_context/);
});

test('Cursor reviews in its sandbox and Q&A mode', async (context) => {
  const time = clock(context);
  const { workspace, executable } = await fixture(context, 'cursor-acp.mjs');
  const thread = cursorAgent(executable, workspace, [], () => {}, undefined, undefined, { askMode: true }, true);
  const seen = JSON.parse(await ask(context, thread, 'review launch')) as { argv: string[]; mode: string };
  assert.deepEqual(seen.argv, ['--trust', '--sandbox', 'enabled', 'acp']);
  assert.equal(seen.mode, 'ask');
  assert.ok(time.given());
});

test('a review runs in the folder it is given and leaves it there', async (context) => {
  const { workspace } = await fixture(context, 'codex-server.mjs');
  await writeFile(path.join(workspace, 'code'), 'x');
  let ran = '';
  const output = await externalText((folder) => {
    ran = folder;
    return { run: async (_input, turn) => { turn.emitText('[]'); }, close: () => {} };
  }, undefined, 'review', 'Review', 100, AbortSignal.timeout(5_000), workspace);
  assert.equal(output, '[]');
  assert.equal(ran, workspace);
  await realpath(path.join(workspace, 'code'));
});
