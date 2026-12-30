import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copiedFromTerminal, noteCopied } from './copied.ts';

test('only several lines copied in a terminal are known again', () => {
  assert.equal(copiedFromTerminal('one\ntwo'), undefined);
  noteCopied({ text: 'one\ntwo\n', command: 'ls', code: 2 });
  assert.deepEqual(copiedFromTerminal('one\r\ntwo'), { text: 'one\ntwo', command: 'ls', code: 2 });
  assert.equal(copiedFromTerminal('one'), undefined);
  noteCopied({ text: 'src/total.ts' });
  assert.equal(copiedFromTerminal('src/total.ts'), undefined);
});
