import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ViewBlock } from '@yokai/workbench-contract';
import { edit, emptyScreen, payload, receive, tick } from './screen-state.ts';

const field = (value: string): ViewBlock => ({ type: 'field', id: 'note', label: 'Note', kind: 'text', value });
const list = (rows: { id: string; selected?: boolean }[]): ViewBlock =>
  ({ type: 'list', id: 'l', label: 'L', selectable: true, rows: rows.map((row) => ({ ...row, title: row.id })) });

test('typed text survives the same content', () => {
  let state = receive(emptyScreen(), [field('')]);
  state = edit(state, 'note', 'mine');
  assert.equal(payload(receive(state, [field('')])).values.note, 'mine');
});

test('a new value from the extension replaces it', () => {
  const state = edit(receive(emptyScreen(), [field('')]), 'note', 'mine');
  assert.equal(payload(receive(state, [field('theirs')])).values.note, 'theirs');
});

test('removed rows and fields leave the payload', () => {
  let state = receive(emptyScreen(), [field(''), list([{ id: 'a' }, { id: 'b' }])]);
  state = tick(tick(edit(state, 'note', 'mine'), 'l', 'a', true), 'l', 'b', true);
  assert.deepEqual(payload(receive(state, [list([{ id: 'b' }])])), { values: {}, selected: { l: ['b'] } });
});

test('rows start ticked from selected and an untick survives', () => {
  const blocks = [list([{ id: 'a', selected: true }, { id: 'b' }])];
  let state = receive(emptyScreen(), blocks);
  assert.deepEqual(payload(state).selected, { l: ['a'] });
  state = tick(state, 'l', 'a', false);
  assert.deepEqual(payload(receive(state, blocks)).selected, { l: [] });
  state = receive(state, [list([{ id: 'a' }, { id: 'b', selected: true }])]);
  assert.deepEqual(payload(state).selected, { l: ['b'] });
});
