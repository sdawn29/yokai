import assert from 'node:assert/strict';
import test from 'node:test';
import { replyParts } from '@yokai/workbench-contract';
import type { AgentTurnView } from '@yokai/workbench-contract';

function sequence(turn: AgentTurnView) {
  return replyParts(turn).map((part) => {
    if (part.kind === 'text') return part.text;
    if (part.kind === 'visual') return part.visual.title;
    return [part.calls.map(({ id }) => id), part.thoughts.map(({ text }) => text)];
  });
}

const turn: AgentTurnView = { id: 'a', prompt: '', response: 'BeforeAfter', status: 'running' };
const call = { id: 'a', title: 'Read', status: 'completed' as const };
const page = { id: 'page', title: 'Chart' };

test('keeps activity on the correct side of each page as text streams', () => {
  const reply = {
    ...turn,
    toolCalls: [{ ...call, responseOffset: 6 }, { ...call, id: 'b', responseOffset: 6 },
      { ...call, id: 'c', responseOffset: 6, precedingPages: 1 }],
    thoughts: [{ text: 'Check', responseOffset: 6, precedingPages: 1 }],
    visuals: [{ ...page, responseOffset: 6 }, { id: 'second', title: 'Map', responseOffset: 6 }],
  };
  const prefix = ['Before', [['a', 'b'], []], 'Chart', [['c'], ['Check']], 'Map'];
  assert.deepEqual(sequence({ ...reply, response: 'Before' }), prefix);
  assert.deepEqual(sequence({ ...reply, status: 'completed' }), [...prefix, 'After']);
});

test('gathers calls with nothing but space between them', () => {
  const spaced = { ...turn, response: 'Before\n\nAfter', toolCalls: [{ ...call, responseOffset: 6 }, { ...call, id: 'b', responseOffset: 8 }] };
  assert.deepEqual(sequence(spaced), ['Before', [['a', 'b'], []], 'After']);
  assert.deepEqual(replyParts(spaced).map((part) => part.kind === 'activity' && part.key), [false, 'activity-6-0', false]);
});

test('keeps legacy activity above text and pages below it', () => {
  assert.deepEqual(sequence({ ...turn, toolCalls: [call], visuals: [page] }), [[['a'], []], 'BeforeAfter', 'Chart']);
});
