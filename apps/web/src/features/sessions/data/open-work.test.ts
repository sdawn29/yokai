import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Project } from '@yokai/workbench-contract';
import { openItems, projectsToRead, readProjects } from './open-work.ts';

const project = (id: string): Project => ({ id, name: `Project ${id}`, folders: [] });
const nothing = { projects: [], waiting: [], work: {}, requests: {} };

test('without a project, those worked on last are read, newest first and only a few', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'never'];
  const projects = ids.map(project);
  const worked = new Map([['a', 1], ['b', 6], ['c', 3], ['d', 4], ['e', 5], ['f', 2]]);
  const read = projectsToRead(projects, worked).map(({ id }) => id);
  assert.deepEqual(read, ['b', 'e', 'd', 'c', 'f']);
  assert.equal(read.length, readProjects);
  assert.deepEqual(projectsToRead(projects, worked, 'never').map(({ id }) => id), ['never']);
});

test('what is most pressing comes first, each with its project', () => {
  const items = openItems({
    projects: [project('a'), project('b')],
    waiting: [{ id: 't', title: 'Add discount codes', projectId: 'b', projectName: 'Project b' }],
    work: { a: { serverFailed: false, changes: { files: 3, added: 48, removed: 12 } }, b: { serverFailed: true } },
    requests: { a: [{ number: 42, label: '#42', noun: 'pull request', title: 'Round tax', state: '2 failed' }] },
  });
  assert.deepEqual(items.map(({ kind, title, project: from }) => [kind, title, from?.name]), [
    ['thread', 'Add discount codes', 'Project b'], ['server', 'Fix the dev server', 'Project b'],
    ['request', 'Fix the checks on #42', 'Project a'], ['changes', 'Review 3 changed files', 'Project a'],
  ]);
  const request = items[2]!;
  assert.equal(request.kind !== 'thread' && request.prompt, 'The checks failed on pull request #42, Round tax. Find out why and fix them.');
});

test('a part still being read, or one that failed, is left out', () => {
  assert.deepEqual(openItems({ ...nothing, projects: [project('a')], work: { a: undefined }, requests: { a: undefined } }), []);
});

test('changes that were not all read are not counted', () => {
  const of = (changes: { files: number; added: number; removed: number; partial?: true }) =>
    openItems({ ...nothing, projects: [project('a')], work: { a: { serverFailed: false, changes } } })[0]!;
  assert.equal(of({ files: 1, added: 1, removed: 0 }).title, 'Review 1 changed file');
  const partial = of({ files: 100, added: 1, removed: 0, partial: true });
  assert.equal(partial.title, 'Review changed files');
  assert.equal('lines' in partial, false);
});
