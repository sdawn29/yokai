import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Confirmation } from '@yokai/workbench-contract';
import { createReviews } from '../src/agents/review-run';

const input = { folder: '/work', commit: 'a'.repeat(40), agent: 'codex', instructions: 'Change !4', changed: ['a.ts'] };
const signal = () => AbortSignal.timeout(5_000);

function reviews(options: { agree?: boolean; answer?: string } = {}) {
  const seen: { asked: Confirmation[]; checkouts: string[]; prompts: string[]; models: (string | undefined)[] } = { asked: [], checkouts: [], prompts: [], models: [] };
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let held = false;
  const service = createReviews({
    write: async () => '',
    models: async (id) => id === 'codex' ? { models: [{ id: 'gpt-a', label: 'GPT A' }, { id: 'gpt-b', label: 'GPT B' }], model: 'gpt-a' } : {},
    agents: () => [{ id: 'codex' }, { id: 'ollama' }],
    external: (id) => id !== 'codex' ? undefined : (_cwd, _roots, _changed, model) => ({
      async run({ prompt }, turn) { seen.prompts.push(prompt); seen.models.push(model); if (held) await gate; turn.emitText(options.answer ?? '[]'); },
      close: () => {},
    }),
    native: (id) => id !== 'ollama' ? undefined : {
      supportsTools: async () => true, reply: async () => ({ role: 'assistant' as const, text: '[]' }),
    },
    confirm: async (question) => { seen.asked.push(question); return options.agree ?? true; },
    checkout: async (folder, commit, _signal, use) => { seen.checkouts.push(`${folder}@${commit}`); return use(process.cwd()); },
  });
  return { service, seen, hold: () => { held = true; }, release: () => release() };
}

test('a review asks first, naming the agent and what limits it', async () => {
  const { service, seen } = reviews({ answer: '[{"level":"low","file":"a.ts","title":"t","comment":"c"}]' });
  assert.deepEqual(await service.list(), [
    { id: 'codex', label: 'Codex', models: [{ id: 'gpt-a', label: 'GPT A' }, { id: 'gpt-b', label: 'GPT B' }], model: 'gpt-a' },
    { id: 'ollama', label: 'Ollama' }]);
  const result = await service.review('GitLab', input, signal());
  assert.equal(result.findings.length, 1);
  assert.equal(result.readCheckout, true);
  assert.match(seen.asked[0]!.title, /Codex/);
  assert.match(seen.asked[0]!.body!, /read files outside the copy/);
  assert.equal(seen.asked[0]!.confirm, 'Start review');
  assert.deepEqual(seen.checkouts, [`/work@${input.commit}`]);
  assert.match(seen.prompts[0]!, /Change !4/);
  assert.deepEqual((await service.review('GitLab', { ...input, agent: 'ollama' }, signal())).findings, []);
});

test('a review runs with the model asked for, says which, and refuses one that is not offered', async () => {
  const { service, seen } = reviews();
  await service.review('GitLab', { ...input, model: 'gpt-b' }, signal());
  assert.ok(seen.asked[0]!.details!.includes('Model: GPT B'));
  await service.review('GitLab', input, signal());
  assert.deepEqual(seen.models, ['gpt-b', 'gpt-a']);
  await assert.rejects(service.review('GitLab', { ...input, model: 'other' }, signal()), { code: 'INVALID_INPUT' });
  assert.equal(seen.asked.length, 2);
});

test('saying no starts nothing', async () => {
  const { service, seen } = reviews({ agree: false });
  await assert.rejects(service.review('GitLab', input, signal()), { code: 'CANCELLED' });
  assert.equal(seen.checkouts.length, 0);
});

test('one review at a time, only with a connected agent, and stopping ends it', async () => {
  const { service, hold, release } = reviews();
  await assert.rejects(service.review('GitLab', { ...input, agent: 'claude' }, signal()), { code: 'NOT_FOUND' });
  hold();
  const stop = new AbortController();
  const first = service.review('GitLab', input, stop.signal);
  await new Promise((resolve) => setImmediate(resolve));
  await assert.rejects(service.review('GitLab', input, signal()), { code: 'BUSY' });
  stop.abort();
  release();
  await assert.rejects(first, { code: 'CANCELLED' });
  await service.review('GitLab', { ...input, agent: 'ollama' }, signal());
});

test('Grok says what stays allowed, as Cursor does', async () => {
  const asked: Confirmation[] = [];
  const service = createReviews({ write: async () => '', models: async () => ({}), agents: () => [{ id: 'grok' }], external: () => () => ({ run: async () => {}, close: () => {} }),
    native: () => undefined, confirm: async (question) => { asked.push(question); return false; }, checkout: async () => { throw new Error('unused'); } });
  await assert.rejects(service.review('GitLab', { ...input, agent: 'grok' }, signal()), { code: 'CANCELLED' });
  assert.match(asked[0]!.body!, /could use them/);
});

test('closing stops the review and waits until its copy is gone', async () => {
  let removed = false;
  const service = createReviews({
    write: async () => '',
    models: async () => ({}),
    agents: () => [{ id: 'codex' }],
    external: () => () => ({
      run: (_input, turn) => new Promise<void>((_, reject) => turn.signal.addEventListener('abort', () => reject(new Error('stopped')))),
      close: () => {},
    }),
    native: () => undefined, confirm: async () => true,
    checkout: async (_folder, _commit, _signal, use) => {
      try { return await use(process.cwd()); }
      finally { await new Promise((resolve) => setTimeout(resolve, 20)); removed = true; }
    },
  });
  const running = assert.rejects(service.review('GitLab', input, signal()), { code: 'CANCELLED' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await service.close();
  assert.ok(removed);
  await running;
});
