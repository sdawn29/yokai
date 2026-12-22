import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { NativeModel, ToolCall } from '../src/agents/native-thread';
import { nativeReview } from '../src/agents/review-tools';

async function folder(context: TestContext) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-native-review-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src'));
  await writeFile(path.join(root, 'src/a.ts'), 'const secretName = 1;\n');
  await writeFile(path.join(root, 'big.txt'), 'x'.repeat(100_000));
  return root;
}

/** Makes the calls it is given, one a round, then answers. */
function model(calls: ToolCall[], tools = true) {
  const seen: { offered: string[]; results: string[]; prompt: string } = { offered: [], results: [], prompt: '' };
  const fake: NativeModel = {
    supportsTools: async () => tools,
    async reply(messages, offered) {
      seen.offered.push(offered.map(({ name }) => name).join(','));
      seen.prompt = messages[0]!.role === 'user' ? messages[0]!.text : '';
      seen.results = messages.flatMap((message) => message.role === 'tool' ? [message.text] : []);
      const next = offered.length ? calls.shift() : undefined;
      return next ? { role: 'assistant', text: '', calls: [next] } : { role: 'assistant', text: '[]' };
    },
  };
  return { fake, seen };
}

const call = (name: string, args: ToolCall['args']): ToolCall => ({ name, args });
const signal = () => AbortSignal.timeout(10_000);

test('a local model lists, reads and searches the folder, and nothing outside it', async (context) => {
  const root = await folder(context);
  const { fake, seen } = model([call('list_files', { path: '.' }), call('read_file', { path: 'src/a.ts' }), call('search_files', { text: 'secretName' }),
    call('read_file', { path: '../outside' }), call('read_file', { path: '/etc/passwd' }), call('read_file', { path: 'big.txt' }), call('write_file', { path: 'x' })]);
  assert.deepEqual(await nativeReview(fake, root, 'Change !4', [], signal()), { answer: '[]', readCheckout: true });
  assert.equal(seen.offered[0], 'list_files,read_file,search_files');
  assert.match(seen.results[0]!, /src\//);
  assert.match(seen.results[1]!, /secretName = 1/);
  assert.match(seen.results[2]!, /src\/a\.ts:1/);
  assert.match(seen.results[3]!, /outside/);
  assert.match(seen.results[4]!, /outside/);
  assert.ok(seen.results[5]!.length <= 33_000);
  assert.match(seen.results[6]!, /no tool/i);
  assert.match(seen.prompt, /Change !4/);
});

test('after forty calls the model is asked to answer without tools', async (context) => {
  const root = await folder(context);
  const { fake, seen } = model(Array.from({ length: 60 }, () => call('list_files', { path: '.' })));
  assert.equal((await nativeReview(fake, root, 'x', [], signal())).answer, '[]');
  assert.equal(seen.results.length, 40);
  assert.equal(seen.offered.at(-1), '');
});

test('a model without tools is given the changed files, and says it read no more', async (context) => {
  const root = await folder(context);
  const { fake, seen } = model([], false);
  assert.deepEqual(await nativeReview(fake, root, 'x', ['src/a.ts', '../outside', 'gone.ts', 'big.txt'], signal()), { answer: '[]', readCheckout: false });
  assert.deepEqual(seen.offered, ['']);
  assert.match(seen.prompt, /secretName = 1/);
  assert.match(seen.prompt, /only the text below/);
  assert.ok(seen.prompt.length < 110_000);
});
