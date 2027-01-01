import assert from 'node:assert/strict';
import { test } from 'node:test';
import { age, sentLabel } from './sent-label.ts';

const now = new Date(2026, 11, 28, 14, 0).getTime();

test('a message is dated by its age or by the clock, which names another day', () => {
  assert.equal(sentLabel(now - 6 * 60_000, now, 'age'), '6 min ago');
  assert.equal(age(now / 1000 - 10, now), 'now');
  const time = (at: number) => new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(at);
  assert.equal(sentLabel(now - 6 * 60_000, now, 'clock'), time(now - 6 * 60_000));
  const yesterday = now - 86_400_000;
  assert.ok(sentLabel(yesterday, now, 'clock').endsWith(`, ${time(yesterday)}`));
  assert.doesNotMatch(sentLabel(yesterday, now, 'clock'), /2026/);
  assert.match(sentLabel(new Date(2025, 0, 2, 9).getTime(), now, 'clock'), /2025/);
});
