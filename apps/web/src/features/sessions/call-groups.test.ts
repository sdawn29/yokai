import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentToolCallView } from '@yokai/workbench-contract';
import { callWords, groupCalls, summarizeCalls, writingPage } from './call-groups.ts';

const call = (id: string, kind: AgentToolCallView['kind'] = 'read', status: AgentToolCallView['status'] = 'completed'): AgentToolCallView =>
  ({ id, kind, status, title: `Call ${id}`, paths: [{ path: `src/${id}.ts` }] });
const ids = (calls: AgentToolCallView[], thoughts: { after?: string }[] = [], settled = new Set(calls.map(({ id }) => id))) =>
  groupCalls(calls, thoughts, settled).map((group) => group.map(({ id }) => id).join(''));

test('looking around folds from two calls, other work from three', () => {
  assert.deepEqual(ids([call('a'), call('b'), call('d', 'edit'), call('e', 'edit')]), ['ab', 'd', 'e']);
  assert.deepEqual(ids(['a', 'b', 'c'].map((id) => call(id, 'edit'))), ['abc']);
  assert.deepEqual(ids([call('a')]), ['a']);
});

test('a call that failed, waits, runs or is unconfirmed is never in a group', () => {
  for (const status of ['failed', 'pending', 'in_progress', 'unconfirmed'] as const)
    assert.deepEqual(ids([call('a'), call('b'), call('c', 'read', status), call('d'), call('e'), call('f')]), ['ab', 'c', 'def']);
});

test('reasoning ends a group', () => {
  assert.deepEqual(ids([call('a'), call('b'), call('c'), call('d')], [{ after: 'c' }]), ['abc', 'd']);
  assert.deepEqual(ids([call('a'), call('b'), call('c')], [{ after: 'b' }]), ['ab', 'c']);
});

test('a call that finished while the log was open keeps its row', () => {
  assert.deepEqual(ids([call('a'), call('b'), call('c'), call('d')], [], new Set(['a', 'b', 'c'])), ['abc', 'd']);
});

const about = (id: string, value: NonNullable<AgentToolCallView['about']>, more: Partial<AgentToolCallView> = {}): AgentToolCallView =>
  ({ id, status: 'completed', title: `Call ${id}`, about: value, ...more });

test('a row says what was done, to what and where, and a call with only a title keeps it', () => {
  const words = (item: AgentToolCallView) => { const { verb, subject, place, argument } = callWords(item); return [verb, subject, place, argument].filter(Boolean).join(' '); };
  assert.equal(words(about('a', { action: 'search', subject: 'shared.db', place: 'src' })), 'Searched for shared.db in src');
  assert.equal(words(about('a', { action: 'search', subject: 'shared.db' }, { status: 'in_progress' })), 'Searching for shared.db');
  assert.equal(words(about('a', { action: 'fetch', subject: 'example.com' }, { status: 'failed' })), 'Open example.com');
  assert.equal(words(about('a', { action: 'tool', subject: 'Get issue', place: 'Jira', argument: 'DESK-214' })), 'Used Get issue from Jira DESK-214');
  assert.equal(words(about('a', { action: 'run', subject: 'pnpm test', purpose: 'Run the tests' })), 'Run the tests pnpm test');
  assert.equal(words(call('a')), 'Read a.ts');
  assert.equal(words({ ...call('a'), kind: undefined, title: 'lint' }), 'lint');
});

test('a summary starts with what changed, names a lone file and leaves out the least telling', () => {
  const work = [about('a', { action: 'search', subject: 'x' }), call('b'), about('c', { action: 'web', subject: 'x' }), about('d', { action: 'tool', subject: 'Get issue', place: 'Jira' }),
    { ...call('e', 'execute'), command: 'pnpm test' }, call('f', 'edit')];
  assert.equal(summarizeCalls(work), 'Edited f.ts, ran 1 command, used Jira');
  assert.equal(summarizeCalls(work.slice(0, 2)), 'Read b.ts, searched once');
  assert.equal(summarizeCalls([call('a', 'edit'), call('b', 'edit'), about('c', { action: 'delete', subject: 'old.ts' })]), 'Edited 2 files, deleted old.ts');
});

test('searches and folders fold together, apart from other tools', () => {
  const other = (id: string, title: string) => ({ ...call(id), kind: undefined, title });
  assert.deepEqual(ids([other('a', 'Search for x'), other('b', 'Search for y'), other('c', 'List files in src'), other('d', 'lint')]), ['abc', 'd']);
});

test('a file touched more than once counts once', () => {
  const same = ['a', 'b', 'c'].map((id) => ({ ...call(id), paths: [{ path: 'src/x.ts' }] }));
  assert.equal(summarizeCalls(same), 'Read x.ts');
  assert.equal(summarizeCalls([{ ...call('a'), kind: undefined, title: 'List files in src' }, call('b')]), 'Read b.ts, listed 1 folder');
});

test('a page counts as being written from its call’s start until it arrives', () => {
  const turn = { status: 'running', toolCalls: [{ id: 'a', title: 'yokai · show_html', status: 'in_progress', precedingPages: 0 }] } as never;
  assert.ok(writingPage(turn));
  assert.ok(!writingPage(Object.assign({}, turn, { visuals: [{ id: 'v', title: 'Chart' }] })));
  assert.ok(!writingPage(Object.assign({}, turn, { status: 'stopped' })));
});
