import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AgentAttachment } from '@yokai/workbench-contract';
import { outputAttachment, withWords } from './output-attachments.ts';
import { placeOutput } from './read-attachments.ts';

const failed = { text: 'AssertionError\n1 failed', command: 'pnpm test', code: 1 };

test('output is named for its command, and goes with a message once', () => {
  assert.deepEqual(outputAttachment(failed), { kind: 'text', name: 'pnpm test', text: failed.text, terminal: { command: 'pnpm test', code: 1 } });
  assert.deepEqual(outputAttachment({ text: 'x' }), { kind: 'text', name: 'Terminal output', text: 'x', terminal: {} });
  const { items } = placeOutput([], outputAttachment(failed));
  assert.equal(placeOutput(items, outputAttachment(failed)).items, items);
  assert.equal(placeOutput(items, outputAttachment({ ...failed, text: '1 failed' })).items.length, 2);
  // A file that happens to say the same is another thing.
  const file: AgentAttachment = { kind: 'text', name: 'pnpm test', text: failed.text };
  assert.equal(placeOutput([file], outputAttachment(failed)).items.length, 2);
});

test('output that does not fit is refused, and what waits stays', () => {
  const large = placeOutput([outputAttachment(failed)], outputAttachment({ text: 'x'.repeat(262_145) }));
  assert.deepEqual([large.items.length, large.problem?.title], [1, 'Output not attached']);
  const full = Array.from({ length: 8 }, (_, at): AgentAttachment => ({ kind: 'text', name: `${at}.txt`, text: 'x' }));
  assert.equal(placeOutput(full, outputAttachment(failed)).problem?.title, 'pnpm test not attached');
});

test('words follow what was typed, and are not repeated', () => {
  assert.equal(withWords('', 'Fix this error'), 'Fix this error');
  assert.equal(withWords('Look here \n', 'Fix this error'), 'Look here\n\nFix this error');
  assert.equal(withWords('Fix this error, please', 'Fix this error'), 'Fix this error, please');
});
