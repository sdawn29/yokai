import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentToolCallView } from '@yokai/workbench-contract';
import { groupCalls, summarizeCalls, writingPage } from './call-groups.ts';

const call = (id: string, kind: AgentToolCallView['kind'] = 'read', status: AgentToolCallView['status'] = 'completed'): AgentToolCallView =>
  ({ id, kind, status, title: `Call ${id}`, paths: [{ path: `src/${id}.ts` }] });
const ids = (calls: AgentToolCallView[], thoughts: { after?: string }[] = [], settled = new Set(calls.map(({ id }) => id))) =>
  groupCalls(calls, thoughts, settled).map((group) => group.map(({ id }) => id).join(''));

test('three finished calls of one kind in a row become a group, two do not', () => {
  assert.deepEqual(ids([call('a'), call('b'), call('c'), call('d', 'edit'), call('e', 'edit')]), ['abc', 'd', 'e']);
});

test('a call that failed, waits, runs or is unconfirmed is never in a group', () => {
  for (const status of ['failed', 'pending', 'in_progress', 'unconfirmed'] as const)
    assert.deepEqual(ids([call('a'), call('b'), call('c', 'read', status), call('d'), call('e'), call('f')]), ['a', 'b', 'c', 'def']);
});

test('reasoning ends a group', () => {
  assert.deepEqual(ids([call('a'), call('b'), call('c'), call('d')], [{ after: 'c' }]), ['abc', 'd']);
  assert.deepEqual(ids([call('a'), call('b'), call('c')], [{ after: 'b' }]), ['a', 'b', 'c']);
});

test('a call that finished while the log was open keeps its row', () => {
  assert.deepEqual(ids([call('a'), call('b'), call('c'), call('d')], [], new Set(['a', 'b', 'c'])), ['abc', 'd']);
});

test('searches, folders and other tools are apart from each other', () => {
  const other = (id: string, title: string) => ({ ...call(id), kind: undefined, title });
  assert.deepEqual(ids([other('a', 'Search for x'), other('b', 'Search for y'), other('c', 'List files in src'), other('d', 'lint')]), ['a', 'b', 'c', 'd']);
});

test('a file touched more than once counts once', () => {
  const same = ['a', 'b', 'c'].map((id) => ({ ...call(id), paths: [{ path: 'src/x.ts' }] }));
  assert.equal(summarizeCalls(same), 'Read 1 file');
  assert.equal(summarizeCalls([{ ...call('a'), kind: undefined, title: 'List files in src' }, call('b')]), 'Listed 1 folder, read 1 file');
});

test('a page counts as being written from its call’s start until it arrives', () => {
  const turn = { status: 'running', toolCalls: [{ id: 'a', title: 'yokai · show_html', status: 'in_progress', precedingPages: 0 }] } as never;
  assert.ok(writingPage(turn));
  assert.ok(!writingPage(Object.assign({}, turn, { visuals: [{ id: 'v', title: 'Chart' }] })));
  assert.ok(!writingPage(Object.assign({}, turn, { status: 'stopped' })));
});
