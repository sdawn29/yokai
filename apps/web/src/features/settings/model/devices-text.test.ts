import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairedText, timeLeft } from './devices-text.ts';

test('a paired device says when it was approved and last used, and a code how long it lasts', () => {
  const now = 10 * 86_400_000;
  assert.equal(pairedText({ approvedAt: now - 3 * 86_400_000, lastUsedAt: now - 10_000 }, now), 'Paired 3 days ago · Used just now');
  assert.equal(pairedText({ approvedAt: now - 2 * 3_600_000, lastUsedAt: now - 5 * 60_000 }, now), 'Paired 2 hours ago · Used 5 minutes ago');
  assert.equal(timeLeft(292_000), '4m 52s left');
  assert.equal(timeLeft(-1), '0m 00s left');
});
