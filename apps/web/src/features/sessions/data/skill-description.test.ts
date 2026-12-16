import assert from 'node:assert/strict';
import { test } from 'node:test';
import { skillDescription } from './skill-description.ts';

test('reads a quoted or plain front matter description', () => {
  assert.equal(skillDescription('---\nname: a\ndescription: "Write notes for a release"\n---\n# A'), 'Write notes for a release');
  assert.equal(skillDescription('---\nname: a\ndescription: Review the tree\n---\nbody'), 'Review the tree');
});

test('joins a folded description and stops at the next key', () => {
  assert.equal(skillDescription('---\ndescription: >\n  First line\n  second line\nname: a\n---\nbody'), 'First line second line');
});

test('falls back to the first paragraph that is not a heading', () => {
  assert.equal(skillDescription('# Release notes\n\nList what changed.\nGroup by feature.\n\nMore.'), 'List what changed. Group by feature.');
  assert.equal(skillDescription('# Only a heading'), undefined);
});

test('shortens long descriptions', () => {
  const text = skillDescription('---\ndescription: ' + 'word '.repeat(200) + '\n---\n') ?? '';
  assert.ok(text.length <= 360 && text.endsWith('…'));
});
