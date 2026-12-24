import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyData, withCtrl } from './keys.ts';

test('a phone key sends what a keyboard would', () => {
  assert.equal(keyData('escape', false), '\x1b');
  assert.equal(keyData('tab', false), '\t');
  assert.equal(keyData('up', false), '\x1b[A');
  assert.equal(keyData('left', true), '\x1bOD');
});

test('Ctrl changes a letter into its control character and leaves the rest', () => {
  assert.equal(withCtrl('c'), '\x03');
  assert.equal(withCtrl('D'), '\x04');
  assert.equal(withCtrl('['), '\x1b');
  assert.equal(withCtrl('1'), '1');
  assert.equal(withCtrl('paste'), 'paste');
});
