import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promptHistory, stepHistory } from './prompt-history.ts';

test('lists prompts newest first without blanks or repeats', () => {
  assert.deepEqual(promptHistory([{ prompt: 'a' }, { prompt: '' }, { prompt: 'b' }, { prompt: 'b' }]), ['b', 'a']);
});

test('Up recalls from an empty field and walks back, Down returns to empty', () => {
  const h = ['new', 'old'];
  let s = stepHistory(h, '', -1, 'ArrowUp')!;
  assert.deepEqual(s, { at: 0, draft: 'new' });
  s = stepHistory(h, s.draft, s.at, 'ArrowUp')!;
  assert.deepEqual(s, { at: 1, draft: 'old' });
  assert.deepEqual(stepHistory(h, 'old', 1, 'ArrowUp'), { at: 1, draft: 'old' });
  s = stepHistory(h, 'old', 1, 'ArrowDown')!;
  s = stepHistory(h, s.draft, s.at, 'ArrowDown')!;
  assert.deepEqual(s, { at: -1, draft: '' });
});

test('leaves typed or edited text alone', () => {
  assert.equal(stepHistory(['x'], 'typing', -1, 'ArrowUp'), undefined);
  assert.equal(stepHistory(['x'], 'x edited', 0, 'ArrowUp'), undefined);
  assert.equal(stepHistory([], '', -1, 'ArrowUp'), undefined);
  assert.equal(stepHistory(['x'], '', -1, 'ArrowDown'), undefined);
});
