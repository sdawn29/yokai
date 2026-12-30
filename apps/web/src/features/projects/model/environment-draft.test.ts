import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftOf, readDraft } from './environment-draft.ts';

test('an environment survives being edited, and empty parts are left out', () => {
  const environment = { devServer: 'pnpm dev', setup: 'pnpm install\npnpm build', files: ['.env', 'apps/web/.env.local'], actions: [{ name: 'Test', command: 'pnpm test' }] };
  assert.deepEqual(readDraft(draftOf(environment)), { environment });
  assert.deepEqual(readDraft({ devServer: ' ', setup: ' \n', files: ' , ', actions: [] }), { environment: {} });
  assert.deepEqual(readDraft({ files: '.env,, .env\n.env.local ,', actions: [] }), { environment: { files: ['.env', '.env.local'] } });
});

test('what cannot be kept says what to do', () => {
  assert.deepEqual(readDraft({ actions: [{ id: 0, name: 'Dev', command: ' ' }] }), { problem: 'Finish or remove the empty action' });
  assert.deepEqual(readDraft({ files: '.env, ../secrets', actions: [] }), { problem: 'Use files inside the project folder, such as .env' });
  assert.deepEqual(readDraft({ files: Array.from({ length: 33 }, (_, index) => `f${index}`).join(','), actions: [] }), { problem: 'Copy up to 32 files' });
});
