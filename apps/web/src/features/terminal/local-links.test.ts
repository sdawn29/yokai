import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localLinks } from '@yokai/workbench-contract';

const found = (text: string) => localLinks(text).map(({ start, end, url }) => [text.slice(start, end), url]);

test('the address a development server prints is a link', () => {
  assert.deepEqual(found('  ➜  Local:   http://localhost:5173/'), [['http://localhost:5173/', 'http://localhost:5173/']]);
  assert.deepEqual(found('Serving on http://0.0.0.0:8000 (http://0.0.0.0:8000/) ...'),
    [['http://0.0.0.0:8000', 'http://localhost:8000/'], ['http://0.0.0.0:8000/', 'http://localhost:8000/']]);
  assert.deepEqual(found('Ready at http://127.0.0.1:3000/a?b=c#d, press q.'), [['http://127.0.0.1:3000/a?b=c#d', 'http://127.0.0.1:3000/a?b=c#d']]);
  assert.deepEqual(found('http://[::1]:4000. http://[::]:4000'), [['http://[::1]:4000', 'http://[::1]:4000/'], ['http://[::]:4000', 'http://localhost:4000/']]);
  assert.deepEqual(found('see http://localhost:1/wiki_(a)'), [['http://localhost:1/wiki_(a)', 'http://localhost:1/wiki_(a)']]);
});

test('nothing beyond this computer is a link', () => {
  for (const text of ['https://example.com', 'http://192.168.1.5:5173/', 'http://localhost.example.com/', 'http://localhost@example.com/', 'http://localhost:80@example.com/',
    'http://127.0.0.1.example.com/', 'file:///etc/passwd', 'localhost:5173', 'http://localhost-evil.test/']) {
    assert.deepEqual(found(text), [], text);
  }
});
