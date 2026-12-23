import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { defaultPreferences } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';
import { lockdown } from '../src/agents/adapter';
import { claudeAgent } from '../src/agents/claude-adapter';
import { fakeClaudeSdk } from './fixtures/claude-sdk';
import type { Reviews } from '../src/agents/review-run';
import { AgentSessions } from '../src/agents/sessions';
import { discover } from '../src/extension/discovery';
import { ExtensionManager } from '../src/extension/manager';

const signal = () => AbortSignal.timeout(5_000);

test('text for an extension comes from the helper model, else the agent last used', async (context) => {
  const asked: { who: string; purpose?: unknown; tools?: number; approval?: string; model?: unknown }[] = [];
  let preferences: Preferences = defaultPreferences;
  const external = (who: string) => (_cwd: string, _extra: string[], _changed: unknown, model?: string, purpose?: unknown) => ({
    async run(_input: unknown, turn: { emitText(text: string): void; requestApproval(details: never): Promise<string> }) {
      asked.push({ who, purpose, model, approval: await turn.requestApproval({} as never) });
      turn.emitText(`from ${who}`);
    },
    close() {},
  });
  const native = {
    ollama: {
      model: { id: 'test-model', name: 'Test model' },
      create: () => assert.fail('Unexpected thread'),
      adapter: {
        supportsTools: async () => true,
        reply: async (_messages: unknown, tools: unknown[]) => { asked.push({ who: 'ollama', tools: tools.length }); return { role: 'assistant' as const, text: 'from ollama' }; },
      },
    },
  };
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {},
    { codex: external('codex'), claude: external('claude') } as never, native as never, () => preferences);
  context.after(() => sessions.stopAll());
  const write = () => sessions.writeText('Describe the change', signal());

  preferences = { ...defaultPreferences, helperModel: 'ollama', agent: 'codex' };
  assert.equal(await write(), 'from ollama');
  assert.equal(asked.at(-1)!.tools, 0);
  preferences = { ...defaultPreferences, agent: 'codex', models: { codex: { modelId: 'small' } } };
  assert.equal(await write(), 'from codex');
  assert.deepEqual(asked.at(-1), { who: 'codex', purpose: 'write', model: 'small', approval: 'denied' });
  preferences = defaultPreferences;
  // With no thread to go by, the first connected agent.
  assert.equal(await write(), 'from codex');
  const sessionId = sessions.create('claude', [tmpdir()]);
  sessions.send({ sessionId, prompt: 'Hello', scenario: 'reply' });
  asked.length = 0;
  for (let attempt = 0; attempt < 100 && !asked.length; attempt++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(await write(), 'from claude');

  const none = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {});
  await assert.rejects(none.writeText('x', signal()), { code: 'NOT_FOUND' });
});

async function asking(context: test.TestContext, manifest: object, call: string, reviews: Reviews) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-write-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'yokai.json'), JSON.stringify({
    sdkVersion: 1, name: 'Writer', version: '1.0.0', id: 'me.writer', main: 'index.js', ...manifest,
    contributes: { commands: [{ id: 'me.writer.go', title: 'Go' }], views: [], tools: [] },
  }));
  await writeFile(path.join(root, 'index.js'), `exports.activate = (context) => context.commands.register('me.writer.go', async ({ signal }) => {
  const result = await ${call};
  return { message: typeof result === 'string' ? result : JSON.stringify(result) };
});`);
  const manager = new ExtensionManager(() => {
    const child = fork(path.join(__dirname, '../src/extension/entry.js'), [], { env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    return {
      send: (message) => { child.send(message); },
      kill: () => { child.kill(); },
      onMessage: (callback) => { child.on('message', callback); },
      onExit: (callback) => { child.once('exit', callback); },
    };
  }, undefined, undefined, undefined, reviews);
  context.after(() => manager.shutdown());
  manager.installTrusted(await discover(root));
  return manager.command('me.writer.go');
}

test('an extension writes text only when its manifest says so', async (context) => {
  const reviews: Reviews = {
    list: async () => [], close: async () => {},
    review: async () => assert.fail('Unexpected review'),
    write: async (instructions) => `wrote ${instructions}`,
  };
  const write = `context.agents.write({ instructions: 'this' }, signal)`;
  assert.deepEqual(await asking(context, { writes: true }, write, reviews), { message: 'wrote this' });
  await assert.rejects(asking(context, {}, write, reviews), { code: 'FORBIDDEN' });
  await assert.rejects(asking(context, { reviews: true }, write, reviews), { code: 'FORBIDDEN' });
  const review = `context.agents.review({ folder: '/', commit: 'a', agent: 'codex', instructions: '', changed: [] }, signal)`;
  await assert.rejects(asking(context, { writes: true }, review, reviews), { code: 'FORBIDDEN' });
});

test('text from what an extension sends is written under a review’s lockdown, with no code to read', () => {
  assert.deepEqual(lockdown('write'), { textOnly: true, locked: true, readsCode: false });
  assert.deepEqual(lockdown('review'), { textOnly: true, locked: true, readsCode: true });
  assert.deepEqual(lockdown('title'), { textOnly: true, locked: false, readsCode: false });
  assert.deepEqual(lockdown(undefined), { textOnly: false, locked: false, readsCode: false });
});

test('Claude writes for an extension with no tools, settings or hooks', async (context) => {
  const sdk = fakeClaudeSdk();
  const thread = claudeAgent('/opt/claude', '/work', [], () => {}, undefined, undefined, undefined, 'write', sdk.load);
  context.after(() => thread.close());
  void thread.run({ prompt: 'Write', scenario: 'reply' }, { signal: AbortSignal.timeout(2_000), emitText: () => {}, requestApproval: async () => 'denied' }).catch(() => {});
  for (let attempt = 0; attempt < 200 && !sdk.queries[0]; attempt++) await new Promise((resolve) => setTimeout(resolve, 5));
  const { options } = sdk.queries[0]!;
  assert.deepEqual(options.tools, []);
  assert.deepEqual(options.settingSources, []);
  assert.deepEqual(options.settings, { disableAllHooks: true });
});
