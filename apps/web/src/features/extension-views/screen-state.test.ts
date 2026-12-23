import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ViewBlock } from '@yokai/workbench-contract';
import { blockKeys, edit, emptyScreen, follow, payload, receive, tick, pendingScreen } from './screen-state.ts';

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

const page = { title: '!17', back: 'back', link: 'https://gitlab.example.com/a/-/merge_requests/17' };
const listScreen: ViewBlock[] = [
  { type: 'text', text: 'group/repo', actions: [{ id: 'refresh', label: 'Refresh', icon: 'refresh' }] },
  { type: 'list', id: 'requests', label: 'Open requests', rows: [{ id: 'mr17', title: 'Cache it', open: { id: 'open', args: 17, page } }] },
];
const requestScreen: ViewBlock[] = [
  { type: 'heading', title: '!17', back: { id: 'back' } },
  { type: 'field', id: 'tab', label: 'Request', kind: 'tabs', value: 'overview', changes: true,
    options: [{ value: 'overview', label: 'Overview' }, { value: 'changes', label: 'Changes', bones: 'list' }] },
  { type: 'list', id: 'files', label: 'Files', rows: [{ id: 'f0', title: 'a.ts', lines: { added: 1, removed: 0 }, open: { id: 'file', args: 'a.ts' } }] },
];

test('opening a row shows its page at once, with a skeleton for the rest', () => {
  const next = pendingScreen(listScreen, { action: 'open', row: { list: 'requests', id: 'mr17' } }, {})!;
  assert.deepEqual(next.blocks, [
    { type: 'heading', title: '!17', back: { id: 'back' }, link: page.link },
    { type: 'text', text: 'Cache it', strong: true },
    { type: 'bones', shape: 'page' },
  ]);
  assert.deepEqual(next.leave, { action: 'back', row: { list: 'requests', id: 'mr17' } });
});

test('a tab keeps what is above it and shows the shape of what is coming', () => {
  const next = pendingScreen(requestScreen, { action: 'tab' }, { tab: 'changes' })!;
  assert.deepEqual(next.blocks, [...requestScreen.slice(0, 2), { type: 'bones', shape: 'list' }]);
});

test('a file opens in its own row, and Back and Refresh keep the list with a turning button', () => {
  assert.deepEqual(pendingScreen(requestScreen, { action: 'file', row: { list: 'files', id: 'f0' } }, {})!.row, { list: 'files', id: 'f0' });
  assert.deepEqual(pendingScreen(requestScreen, { action: 'back' }, {}, listScreen), { blocks: listScreen, spinning: true });
  assert.deepEqual(pendingScreen(listScreen, { action: 'refresh' }, {}), { blocks: listScreen, spinning: true });
  assert.equal(pendingScreen(requestScreen, { action: 'something' }, {}), undefined);
});

test('a note is ticked and typed in like a row and a field', () => {
  const blocks: ViewBlock[] = [{ type: 'list', id: 'files', label: 'Files', rows: [{ id: 'f0', title: 'a.ts',
    notes: [{ id: 'n0', title: 'Unused', selected: true, field: { id: 'comment', label: 'Comment', value: 'Remove' } }, { id: 'n1', title: 'Slow', selected: true }] }] }];
  const state = tick(edit(receive(emptyScreen(), blocks), 'comment', 'Mine'), 'files', 'n1', false);
  assert.deepEqual(payload(receive(state, blocks)), { values: { comment: 'Mine' }, selected: { files: ['n0'] } });
});

test('the refresh of a heading turns in place', () => {
  const blocks: ViewBlock[] = [{ type: 'heading', title: 'group/repo', refresh: { id: 'refresh' } }];
  assert.deepEqual(pendingScreen(blocks, { action: 'refresh' }, {}), { blocks, spinning: true });
});
