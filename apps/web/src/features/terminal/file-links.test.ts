import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileLinks } from './file-links.ts';

const found = (text: string) => fileLinks(text).map(({ start, end, path, line }) => [text.slice(start, end), path, line]);

test('paths that programs print are links, with their line', () => {
  assert.deepEqual(found(' ❯ src/total.ts:12:5'), [['src/total.ts:12:5', 'src/total.ts', 12]]);
  assert.deepEqual(found('    at total (src/total.ts:12:5)'), [['src/total.ts:12:5', 'src/total.ts', 12]]);
  assert.deepEqual(found('    at total (/work/shop/src/total.ts:12:5)'), [['/work/shop/src/total.ts:12:5', '/work/shop/src/total.ts', 12]]);
  assert.deepEqual(found('./src/a.test.tsx, ../lib/b.py'), [['./src/a.test.tsx', 'src/a.test.tsx', undefined], ['../lib/b.py', '../lib/b.py', undefined]]);
  assert.deepEqual(found('main.go:7: undefined: x'), [['main.go:7', 'main.go', 7]]);
  assert.deepEqual(found('app/(shop)/[id]/page.tsx:3'), [['app/(shop)/[id]/page.tsx:3', 'app/(shop)/[id]/page.tsx', 3]]);
  assert.deepEqual(found('src/total.ts(12,5): error'), [['src/total.ts', 'src/total.ts', undefined]]);
});

test('what is no path in the folder is left alone', () => {
  for (const text of ['https://example.com/a/b.html', 'http://localhost:5173/src/main.ts', 'example.com/index.html', 'storefront@0.4.0 test', '12/30/2026', 'and/or', 'v1.2.3',
    'done in 1.5s', 'localhost.dev:80', '~/notes/a.md', 'origin/main', 'package.json']) assert.deepEqual(found(text), [], text);
});
