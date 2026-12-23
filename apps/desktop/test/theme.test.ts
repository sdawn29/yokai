import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrastRatio, createTheme, defaultPreferences, formatTheme, parseTheme, readPreferences, themePresets, toHex, toLch } from '@yokai/workbench-contract';
import type { ThemeMode, ThemeSeed } from '@yokai/workbench-contract';

const modes: ThemeMode[] = ['dark', 'light'];

function assertReadable(seed: ThemeSeed, mode: ThemeMode) {
  const { colors, syntax } = createTheme(seed, mode);
  const { ink, muted, subtle, accent, link, positive, caution, danger, info, violet } = colors;
  for (const text of [ink, muted, subtle, accent, link, positive, caution, danger, info, violet, ...Object.values(syntax)]) {
    for (const ground of [colors.canvas, colors.sidebar, colors.inset, colors.panel, colors.raised]) {
      const ratio = contrastRatio(text, ground);
      assert.ok(ratio >= 4.5, `${text} on ${ground} is ${ratio.toFixed(2)} in ${mode} ${formatTheme(seed)}`);
    }
  }
  assert.ok(contrastRatio(colors.primary, colors['on-primary']) >= 4.5, `Button text in ${mode} ${formatTheme(seed)}`);
}

test('colors survive the trip through OKLCH', () => {
  for (const hex of ['#000000', '#ffffff', '#5a8dee', '#ff0000', '#00ff00', '#0f0f0f']) assert.equal(toHex(toLch(hex)), hex);
});

test('text stays readable in every preset and in themes nobody would choose', () => {
  for (const preset of themePresets) for (const mode of modes) assertReadable(preset[mode], mode);
  const levels = ['00', '80', 'ff'];
  const colors = levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => `#${r}${g}${b}`)));
  for (const mode of modes) for (const base of colors) for (const accent of colors) for (const contrast of [0, 100]) assertReadable({ base, accent, contrast }, mode);
});

test('more contrast moves text and surfaces further apart', () => {
  const [low, high] = [0, 100].map((contrast) => createTheme({ ...themePresets[0]!.dark, contrast }, 'dark').colors);
  assert.ok(contrastRatio(high!.ink, high!.canvas) > contrastRatio(low!.ink, low!.canvas));
  assert.ok(contrastRatio(high!.edge, high!.canvas) > contrastRatio(low!.edge, low!.canvas));
});

test('a shared theme reads back, and anything else is refused', () => {
  for (const preset of themePresets) for (const mode of modes) assert.deepEqual(parseTheme(formatTheme(preset[mode])), { mode, seed: preset[mode] });
  assert.deepEqual(parseTheme(' #0F0F0F, #ECECEC, 30 ')?.seed, themePresets[0]!.dark);
  for (const text of ['', '#fff,#000,30', '#ffffff,#000000', '#ffffff,#000000,101', '#ffffff,#000000,1.5', '#ffffff,#000000,30,1', 'red;}']) assert.equal(parseTheme(text), undefined);
});

test('a palette saved by name becomes its theme, and a broken theme goes back to the default', () => {
  const matcha = themePresets.find(({ id }) => id === 'matcha')!;
  assert.deepEqual(readPreferences({ palette: 'matcha' }).themes, { dark: matcha.dark, light: matcha.light });
  assert.deepEqual(readPreferences({ palette: 'gone' }).themes, defaultPreferences.themes);
  assert.deepEqual(readPreferences({ themes: { dark: { base: 'red', accent: '#ffffff', contrast: 1 } } }).themes, defaultPreferences.themes);
});
