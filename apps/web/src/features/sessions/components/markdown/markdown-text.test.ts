import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitBlocks } from './blocks.ts';
import { fileTarget } from './links.ts';
import { prepareText } from './prepare-text.ts';

const pieces = (text: string) => splitBlocks(text).map((block) => block.text);

test('a reply is cut only where each piece renders as it would in the whole', () => {
  const text = 'One\n\nTwo\n\n```\na\n\nb\n```\n\nThree';
  assert.deepEqual(pieces(text), ['One\n\n', 'Two\n\n', '```\na\n\nb\n```\n\n', 'Three']);
  assert.equal(pieces(text).join(''), text);
  assert.deepEqual(splitBlocks('a\n\nb').map(({ offset }) => offset), [0, 3]);
  // A list keeps its numbering, an open fence and a formula stay whole.
  assert.equal(pieces('1. a\n\n2. b\n\n   more').length, 1);
  assert.equal(pieces('```\na\n\nb').length, 1);
  assert.equal(pieces('$$\nx\n\ny\n$$').length, 1);
  for (const spanning of ['A[^1]\n\n[^1]: note', '[a][b]\n\n[b]: https://example.com', '<div>\n\ntext\n\n</div>']) {
    assert.equal(pieces(spanning).length, 1, spanning);
  }
  assert.equal(pieces('Code holds `x`\n\n```ts\n[^1]: not a footnote\n```').length, 2);
});

test('TeX brackets become dollars, and scripts go whole, outside code', () => {
  assert.equal(prepareText('a <script>run()</script>b `<style>x</style>`'), 'a b `<style>x</style>`');
  assert.equal(prepareText('\\(a+b\\) and \\[c\\]'), '$a+b$ and $$c$$');
  assert.equal(prepareText('Run `echo \\(a\\)` or\n```sh\necho \\[b\\]\n```\n'), 'Run `echo \\(a\\)` or\n```sh\necho \\[b\\]\n```\n');
  assert.equal(prepareText('Still streaming\n```sh\necho \\(a\\)'), 'Still streaming\n```sh\necho \\(a\\)');
});

test('a link to a workspace file gives its path and line', () => {
  assert.deepEqual(fileTarget('src/a.ts:12:3'), { path: 'src/a.ts', line: 12 });
  assert.deepEqual(fileTarget('./src/a%20b.ts#L4-L9'), { path: 'src/a b.ts', line: 4 });
  assert.deepEqual(fileTarget('file:///tmp/a.ts'), { path: '/tmp/a.ts' });
  for (const other of ['#top', 'mailto:a@example.com', 'javascript:alert(1)', '//host/share']) assert.equal(fileTarget(other), undefined, other);
});
