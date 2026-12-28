import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contextPercent, limitReadings, limitWarning, resetLabel, usageTone } from './usage-left.ts';

const now = new Date(2026, 11, 28, 14, 0).getTime();
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

test('a share reads as 100% only once it is used up', () => {
  assert.equal(contextPercent({ used: 199_900, size: 200_000 }), 99);
  assert.equal(contextPercent({ used: 210_000, size: 200_000 }), 100);
  assert.deepEqual([79, 80, 94, 95].map((percent) => usageTone(percent)?.dot), [undefined, 'caution', 'caution', 'danger']);
});

test('a window says nothing once it has reset, and only Claude Code and Codex have any', () => {
  const limits = { claude: { session: { used: 87.4, resetsAt: at(28, 17, 30) }, week: { used: 100, resetsAt: at(28, 13) } } };
  assert.deepEqual(limitReadings(limits, 'claude', now), [{ id: 'session', name: '5-hour limit', percent: 87, resetsAt: at(28, 17, 30) }]);
  assert.deepEqual(limitReadings(limits, 'codex', now), []);
  assert.deepEqual(limitReadings(limits, 'grok', now), []);
  assert.deepEqual(limitReadings(undefined, 'claude', now), []);
});

test('a reset is a time today, a weekday this week and a date a week on', () => {
  assert.equal(resetLabel(at(28, 17, 30), now, 'en-GB'), 'Resets 17:30');
  assert.equal(resetLabel(at(29, 12, 30), now, 'en-GB'), 'Resets Tue 12:30');
  assert.equal(resetLabel(new Date(2027, 0, 4, 12, 30).getTime(), now, 'en-GB'), 'Resets 4 Jan 12:30');
});

test('a window is warned about from 80% and is reached at 100%', () => {
  const reading = { id: 'session', name: '5-hour limit', resetsAt: at(28, 17, 30) } as const;
  assert.equal(limitWarning({ ...reading, percent: 79 }, 'Claude Code', now, 'en-GB'), undefined);
  assert.deepEqual(limitWarning({ ...reading, percent: 87 }, 'Claude Code', now, 'en-GB'),
    { reached: false, text: '87% of Claude Code’s 5-hour limit is used. It resets at 17:30.' });
  assert.deepEqual(limitWarning({ ...reading, percent: 100, resetsAt: at(29, 9) }, 'Codex', now, 'en-GB'),
    { reached: true, text: 'You have reached Codex’s 5-hour limit. It resets on Tue at 9:00.' });
  assert.equal(limitWarning({ ...reading, percent: 100, resetsAt: undefined }, 'Codex', now)?.text, 'You have reached Codex’s 5-hour limit.');
});
