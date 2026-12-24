import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { lastLine, threadDay } from './thread-status.ts';

test('a phone lists a thread by the time today, then the day, then the date', () => {
  const now = new Date(2026, 11, 24, 0, 30).getTime();
  const day = (...at: [number, number, number, number, number]) => threadDay(new Date(...at).getTime(), now, 'en-GB');
  assert.equal(day(2026, 11, 24, 0, 5), '0:05');
  assert.equal(day(2026, 11, 23, 23, 50), 'Yesterday');
  assert.equal(day(2026, 11, 18, 9, 0), 'Friday');
  assert.equal(day(2026, 11, 17, 9, 0), '17 Dec');
  assert.equal(day(2025, 11, 17, 9, 0), '17 Dec 2025');
});

test('the newest message reads as one plain line', () => {
  const line = (response: string, prompt = 'Ask') => lastLine({ turns: [{ response, prompt } as AgentTurnView] });
  assert.equal(line('## Done\n\n- Changed **two** files in `src`\n- See [notes](a.md)'), 'Done Changed two files in src See notes');
  assert.equal(line('```ts\nconst a_b = 1 * 2;\n```'), 'const a_b = 1 * 2;');
  assert.equal(line('', 'Fix it'), 'Fix it');
  assert.equal(lastLine({ turns: [] }), 'Not started');
});
