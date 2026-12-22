import assert from 'node:assert/strict';
import test from 'node:test';
import { approvalAnswers } from './approval-answers.ts';

const call = (id: string, command: string, status: 'completed' | 'in_progress' = 'completed') =>
  ({ id, title: command, kind: 'execute' as const, command, status });
const approval = (id: string, command: string | undefined, status: 'approved' | 'denied' | 'pending') =>
  ({ id, description: 'Run', status, ...(command && { view: { command } }) });

test('an answer goes to the call with the same command, once each, and the rest are kept apart', () => {
  const { byCall, rest, waiting } = approvalAnswers({
    toolCalls: [call('a', 'pnpm test'), call('b', 'pnpm test'), call('c', 'ls')],
    earlierApprovals: [approval('1', 'pnpm test', 'approved'), approval('2', undefined, 'denied')],
    approval: approval('3', 'pnpm test', 'denied'),
  });
  assert.deepEqual([...byCall].map(([id, { status }]) => [id, status]), [['a', 'approved'], ['b', 'denied']]);
  assert.deepEqual(rest.map(({ id }) => id), ['2']);
  assert.equal(waiting, undefined);
});

test('the call behind a pending approval is the last unfinished one with its command', () => {
  assert.equal(approvalAnswers({
    toolCalls: [call('a', 'pnpm test'), call('b', 'pnpm test', 'in_progress'), call('c', 'ls', 'in_progress')],
    approval: approval('1', 'pnpm test', 'pending'),
  }).waiting, 'b');
});
