import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageErrorLimits } from '@yokai/workbench-contract';
import { PageErrors } from '../src/main/page-errors';

test('the same error is one error that happened again', () => {
  const errors = new PageErrors();
  for (let at = 0; at < 3; at++) errors.logged('TypeError: no price\n    at total', 'http://localhost:5173/src/total.ts?t=17', 14);
  errors.logged('TypeError: no price\n    at total', 'http://localhost:5173/src/total.ts?t=17', 20);
  assert.deepEqual(errors.list().map(({ title, where, times }) => [title, where, times]),
    [['TypeError: no price', '/src/total.ts:14', 3], ['TypeError: no price', '/src/total.ts:20', 1]]);
  assert.match(errors.list()[0]!.text, /at total\n {2}at http:\/\/localhost:5173\/src\/total\.ts\?t=17:14$/);
});

test('a failed request is told once, by its path on the page’s own site', () => {
  const errors = new PageErrors();
  errors.logged('Failed to load resource: the server responded with a status of 500 ()', 'https://shop.example/api', 0);
  assert.equal(errors.size, 0);
  const page = 'https://shop.example/pay';
  errors.failed({ method: 'POST', url: 'https://shop.example/api?key=secret', type: 'xhr', how: '500' }, page);
  errors.failed({ method: 'GET', url: 'https://cdn.example/a.js', type: 'script', how: 'net::ERR_FAILED' }, page);
  assert.deepEqual(errors.list().map(({ title, where }) => [title, where]), [['POST /api', '500'], ['GET cdn.example/a.js', 'net::ERR_FAILED']]);
  assert.doesNotMatch(JSON.stringify(errors.list()), /secret/);
});

test('server code that React names in its own way is told by its file', () => {
  const errors = new PageErrors();
  errors.logged('TypeError: no price', 'about://React/Server/file:///shop/.next/page.js?id=app/page.tsx', 16);
  assert.equal(errors.list()[0]!.where, 'page.js:16');
  assert.match(errors.list()[0]!.text, /at about:\/\/React\/Server\/file:\/\/\/shop\/\.next\/page\.js\?id=app\/page\.tsx:16$/);
});

test('what went wrong in a file is over once Vite has replaced it', () => {
  const errors = new PageErrors();
  const page = 'http://localhost:5173/';
  errors.logged('Uncaught TypeError: no price', `${page}src/App.tsx?t=17`, 12);
  errors.failed({ method: 'GET', url: `${page}src/App.tsx?t=18`, type: 'script', how: '500' }, page);
  errors.logged('[vite] Failed to reload /src/App.tsx. This could be due to syntax errors.', `${page}@vite/client`, 364);
  // It says so after a failure too.
  errors.replaced('[vite] hot updated: /src/App.tsx');
  assert.equal(errors.size, 3);
  errors.logged('No total', `${page}src/total.ts`, 3);
  errors.failed({ method: 'POST', url: `${page}api/discount`, type: 'xhr', how: '500' }, page);
  const left = () => errors.list().map(({ title }) => title);
  errors.replaced('[vite] hot updated: /src/App.ts');
  errors.replaced('hot updated: /src/App.tsx');
  assert.equal(errors.size, 5);
  errors.replaced('[vite] hot updated: /src/App.tsx');
  assert.deepEqual(left(), ['No total', 'POST /api/discount']);
  errors.replaced('[vite] hot updated: /src/total.ts via /src/App.tsx');
  assert.deepEqual(left(), ['POST /api/discount']);
});

test('a page cannot fill it: only the newest are kept, each cut to its limit', () => {
  const errors = new PageErrors();
  for (let at = 0; at <= pageErrorLimits.count; at++) errors.logged(`${at} ${'x'.repeat(9_000)}`, `http://localhost/${'y'.repeat(9_000)}`, at);
  assert.equal(errors.size, pageErrorLimits.count);
  const [first] = errors.list();
  assert.match(first!.title, /^1 /);
  assert.ok(first!.title.length <= pageErrorLimits.title && first!.where.length <= pageErrorLimits.where && first!.text.length <= pageErrorLimits.text + 400);
  errors.logged('', '', 0);
  assert.equal(errors.list().at(-1)!.title, 'An empty error');
});
