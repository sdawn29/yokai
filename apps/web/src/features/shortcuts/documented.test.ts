import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { actionList } from './actions.ts';

test('the user guide lists every shortcut with its default', () => {
  const names: Record<string, string> = { mod: 'Cmd', shift: 'Shift', alt: 'Option', enter: 'Enter', backspace: 'Delete' };
  const guide = readFileSync(new URL('../../../../../docs/user/keybindings.md', import.meta.url), 'utf8');
  for (const { label, chord } of actionList) {
    const keys = chord ? chord.split('+').map((key) => names[key] ?? key.toUpperCase()).join('+') : 'None';
    assert.ok(guide.includes(`| ${label} | ${keys} |`), `docs/user/keybindings.md lacks ${label}: ${keys}`);
  }
});
