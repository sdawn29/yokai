import assert from 'node:assert/strict';
import test from 'node:test';
import { groupResults } from './results.ts';
import type { Entry } from './results.ts';

function row(id: string, options: Partial<Entry> = {}): Entry {
  return { id, title: id, kind: 'Threads', select() {}, ...options };
}

test('urgent threads take priority, archived and unavailable items stay out of the home list', () => {
  const entries = [
    row('wait', { pinned: true, status: 'Approval needed' }), row('failed', { status: 'Failed' }),
    row('old', { archived: true, pinned: true }), row('project', { kind: 'Projects', pinned: true }),
    row('recent', { activity: 30 }), row('older', { activity: 10 }), row('action:thread.new', { kind: 'Actions' }),
    row('action:side.files', { kind: 'Actions' }),
  ];
  const groups = groupResults(entries, 'All', '', ['missing', 'project', 'wait', 'action:thread.new', 'older']);
  assert.deepEqual([...groups].map(([label, items]) => [label, items.map(item => item.id)]), [
    ['Needs you', ['wait', 'failed']], ['Pinned', ['project']],
    ['Recent', ['action:thread.new', 'older', 'recent']], ['Quick actions', ['action:side.files']],
  ]);
});

test('scopes preserve matches from the transcript and file indexes and search extension identifiers', () => {
  const entries = [
    row('saved', { matched: true, snippet: 'Matching words from the reply', archived: true, group: 'Archived' }),
    row('draft', { kind: 'Files', matched: true }), row('command', { kind: 'Extensions', keywords: 'example.hello.greet', detail: 'Hello Yokai' }),
  ];
  assert.deepEqual([...groupResults(entries, 'Threads', 'matching', []).keys()], ['Archived']);
  assert.deepEqual([...groupResults(entries, 'Files', 'src/draft', []).keys()], ['Files']);
  assert.equal(groupResults(entries, 'Extensions', 'YOKAI example.hello', []).get('Extensions')?.[0]?.id, 'command');
  assert.equal(groupResults(entries, 'Projects', 'draft', []).size, 0);
});
