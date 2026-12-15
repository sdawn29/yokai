import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ariaChord, chordFrom, formatChord, isReserved } from './chords.ts';

const press = (key: string, code: string, held: { meta?: true; ctrl?: true; alt?: true; shift?: true } = {}) =>
  ({ key, code, metaKey: !!held.meta, ctrlKey: !!held.ctrl, altKey: !!held.alt, shiftKey: !!held.shift });

test('Command is mod on macOS and Ctrl is mod elsewhere', () => {
  assert.equal(chordFrom(press('k', 'KeyK', { meta: true }), true), 'mod+k');
  assert.equal(chordFrom(press('k', 'KeyK', { ctrl: true }), false), 'mod+k');
  assert.equal(chordFrom(press('k', 'KeyK', { ctrl: true }), true), 'ctrl+k');
  assert.equal(chordFrom(press('k', 'KeyK', { meta: true }), false), undefined);
});

test('shifted and Option keys are named for the physical key', () => {
  assert.equal(chordFrom(press('{', 'BracketLeft', { meta: true, shift: true }), true), 'mod+shift+[');
  assert.equal(chordFrom(press('∫', 'KeyB', { meta: true, alt: true }), true), 'mod+alt+b');
  assert.equal(chordFrom(press('!', 'Digit1', { meta: true, shift: true }), true), 'mod+shift+1');
});

test('a plain letter follows the keyboard layout', () => {
  // Dvorak types K on the key that QWERTY calls V.
  assert.equal(chordFrom(press('k', 'KeyV', { meta: true }), true), 'mod+k');
});

test('typing, lone modifiers and unnamed keys make no chord', () => {
  assert.equal(chordFrom(press('k', 'KeyK'), true), undefined);
  assert.equal(chordFrom(press('K', 'KeyK', { shift: true }), true), undefined);
  assert.equal(chordFrom(press('Meta', 'MetaLeft', { meta: true }), true), undefined);
  assert.equal(chordFrom(press('Escape', 'Escape', { meta: true }), true), undefined);
});

test('only Send accepts plain Enter and modifiers never match it', () => {
  const enter = press('Enter', 'Enter');
  for (const mac of [true, false]) {
    assert.equal(chordFrom(enter, mac), undefined);
    assert.equal(chordFrom(enter, mac, 'composer.send'), 'enter');
    for (const modifier of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey']) {
      assert.notEqual(chordFrom({ ...enter, [modifier]: true }, mac, 'composer.send'), 'enter');
    }
  }
});

test('editing and window keys are reserved', () => {
  for (const chord of ['mod+c', 'mod+v', 'mod+q', 'mod+w', 'mod+r']) assert.ok(isReserved(chord), chord);
  assert.ok(!isReserved('mod+k'));
});

test('chords read the way each platform writes them', () => {
  assert.equal(formatChord('mod+alt+shift+b', true), '⌥⇧⌘B');
  assert.equal(formatChord('mod+alt+shift+b', false), 'Ctrl+Alt+Shift+B');
  assert.equal(formatChord('mod+enter', true), '⌘↵');
  assert.equal(ariaChord('mod+shift+enter', true), 'Meta+Shift+Enter');
  assert.equal(ariaChord('mod+[', false), 'Control+[');
});
