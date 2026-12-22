import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ViewBlock } from '@yokai/workbench-contract';
import { blockKeys, edit, emptyScreen, follow, payload, receive, tick } from './screen-state.ts';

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

test('a choice the extension no longer offers is dropped', () => {
  const choice = (options: string[]): ViewBlock => ({ type: 'field', id: 'base', label: 'Base', kind: 'select', value: 'main',
    options: options.map((value) => ({ value, label: value })) });
  const state = edit(receive(emptyScreen(), [choice(['main', 'dev'])]), 'base', 'dev');
  assert.equal(payload(receive(state, [choice(['main'])])).values.base, 'main');
});

test('typed text belongs to the dialog it was typed in', () => {
  const first = follow({ key: '', state: emptyScreen() }, 'Comment on 1', [field('')]);
  const typed = { ...first, state: edit(first.state, 'note', 'for one') };
  assert.equal(follow(typed, 'Comment on 1', [field('')]).state.values.note, 'for one');
  assert.equal(follow(typed, 'Comment on 2', [field('')]).state.values.note, '');
  // Loading again keeps what was typed until the content is back.
  assert.equal(follow(typed, 'Comment on 1', undefined).state.values.note, 'for one');
});

test('a block keeps its key when another appears above it', () => {
  const columns: ViewBlock = { type: 'columns', main: [], side: [] };
  const notice: ViewBlock = { type: 'notice', tone: 'info', title: 'New', text: '' };
  assert.equal(blockKeys([columns])[0], blockKeys([notice, columns])[1]);
});
