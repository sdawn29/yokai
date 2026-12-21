import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitKeys } from './split-keys.ts';

test('splits Mac symbols and a trailing key', () => {
  assert.deepEqual(splitKeys('⇧⌘K'), ['⇧', '⌘', 'K']);
  assert.deepEqual(splitKeys('⌘↵'), ['⌘', '↵']);
  assert.deepEqual(splitKeys('⌘PgUp'), ['⌘', 'PgUp']);
  assert.deepEqual(splitKeys('/'), ['/']);
});

test('splits words on plus and keeps a plus key', () => {
  assert.deepEqual(splitKeys('Ctrl+Shift+K'), ['Ctrl', 'Shift', 'K']);
  assert.deepEqual(splitKeys('Ctrl++'), ['Ctrl', '+']);
  assert.deepEqual(splitKeys('+'), ['+']);
});
