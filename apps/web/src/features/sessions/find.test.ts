import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { findLimit, findMatches } from './find.ts';

const turn = (id: string, prompt: string, response: string, steers?: string[]) =>
  ({ id, prompt, response, steers, status: 'completed' }) as AgentTurnView;

test('finds every occurrence in prompts, steers and replies, oldest first', () => {
  const matches = findMatches([turn('a', 'Search [x.ts](search/x.ts)', 'A search, then **Search** again.', ['search more'])], ' SEARCH ');
  assert.deepEqual(matches.map(({ part, nth, author }) => [part, nth, author]),
    [['prompt', 0, 'You'], ['steer-0', 0, 'You'], ['reply', 0, 'Agent'], ['reply', 1, 'Agent']]);
  assert.deepEqual(matches[3]!.snippet, ['search, then ', 'Search', ' again.']);
});

test('reads a query literally and ignores link addresses', () => {
  const turns = [turn('a', 'Why?', 'See [the guide](https://example.com/a.b) for (a.b).')];
  assert.equal(findMatches(turns, 'a.b').length, 1);
  assert.equal(findMatches(turns, '?').length, 1);
  assert.equal(findMatches(turns, '  ').length, 0);
});

test('stops at the limit', () => {
  assert.equal(findMatches([turn('a', 'x', 'x'.repeat(findLimit * 2))], 'x').length, findLimit);
});

test('find targets the text on each side of inline activity and pages', () => {
  const reply: AgentTurnView = {
    ...turn('a', '', 'onetwoone'),
    toolCalls: [{ id: 'read', title: 'Read', status: 'completed', responseOffset: 3 }],
    visuals: [{ id: 'page', title: 'one', responseOffset: 6 }],
  };
  assert.deepEqual(findMatches([reply], 'one').map(({ part, nth }) => [part, nth]), [['reply', 0], ['reply-6', 0]]);
  assert.deepEqual(findMatches([reply], 'twoone'), []);
});
