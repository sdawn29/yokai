import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { CopyButton, Input, Radio, RadioGroup } from '@yokai/ui';
import { createTheme, defaultPreferences, formatTheme, parseTheme, sameTheme, themePresets } from '@yokai/workbench-contract';
import type { ThemeMode, ThemeSeed } from '@yokai/workbench-contract';
import { usePreferences, useResolvedTheme, useShowPreferences } from '../../../app/preferences';
import { YokaiMark } from '../../../app/yokai-mark';
import { workbenchClient } from '../../../platform/client';
import type { SettingRow } from './rows';

const previews = new Map(themePresets.flatMap((preset) => (['dark', 'light'] as const).map((mode) =>
  [preset.id + mode, Object.fromEntries(Object.entries(createTheme(preset[mode], mode).colors).map(([name, color]) => [`--color-${name}`, color])) as CSSProperties])));

/** Each theme as the window it makes, with the spirit in its accent. */
function ThemeTiles({ mode, seed, onChange }: { mode: ThemeMode; seed: ThemeSeed; onChange(seed: ThemeSeed): void }) {
  const chosen = themePresets.find((preset) => sameTheme(preset[mode], seed))?.id ?? '';
  return <RadioGroup aria-label="Color theme" value={chosen} className="-mx-2 grid min-w-0 flex-1 grid-cols-2 gap-1 @lg:grid-cols-3"
    onValueChange={(id) => {
      const preset = themePresets.find((item) => item.id === id);
      if (preset) onChange(preset[mode]);
    }}>
    {themePresets.map(({ id, name }) => <Radio key={id} value={id} aria-label={name}
      className="ui-press grid h-auto w-full min-w-0 grid-cols-1 place-items-stretch gap-2 rounded-field border-0 bg-transparent p-2 text-start text-xs text-muted hover:bg-raised aria-checked:bg-selected aria-checked:font-semibold aria-checked:text-ink">
      <span aria-hidden="true" style={previews.get(id + mode)} className="flex h-16 min-w-0 overflow-hidden rounded-control bg-canvas">
        <span className="grid w-1/4 content-start gap-1 bg-sidebar p-2">
          <span className="h-1 rounded-sm bg-subtle" /><span className="h-1 rounded-sm bg-edge" /><span className="h-1 rounded-sm bg-edge" />
        </span>
        <span className="grid flex-1 place-items-center text-primary"><YokaiMark size={28} /></span>
      </span>
      <span className="px-1">{name}</span>
    </Radio>)}
  </RadioGroup>;
}

const hex = /^#[0-9a-f]{6}$/i;

/** The system's color picker, and the same color as text. */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  const [draft, setDraft] = useState<string>();
  return <span className="flex items-center gap-2">
    <input type="color" aria-label={label} className="color-swatch" value={value} onChange={({ target }) => onChange(target.value.toLowerCase())} />
    <Input aria-label={`${label} as hex`} spellCheck={false} maxLength={7} className="ui-input h-8 w-24 px-3 font-mono text-xs"
      value={draft ?? value} data-invalid={(draft !== undefined && !hex.test(draft)) || undefined} aria-invalid={draft !== undefined && !hex.test(draft)}
      onValueChange={(text) => { setDraft(text); if (hex.test(text)) onChange(text.toLowerCase()); }} onBlur={() => setDraft(undefined)} />
  </span>;
}

function ShareField({ seed, onPaste }: { seed: ThemeSeed; onPaste(theme: { mode: ThemeMode; seed: ThemeSeed }): void }) {
  const [text, setText] = useState('');
  const bad = text !== '' && !parseTheme(text);
  return <span className="flex items-center gap-2">
    <Input aria-label="Paste a theme" spellCheck={false} placeholder={formatTheme(seed)} className="ui-input h-8 w-52 px-3 font-mono text-xs"
      value={text} data-invalid={bad || undefined} aria-invalid={bad} onBlur={() => setText('')}
      onValueChange={(next) => {
        const theme = parseTheme(next);
        setText(theme ? '' : next);
        if (theme) onPaste(theme);
      }} />
    <CopyButton label="Copy theme" onCopy={() => workbenchClient.agents.copyReplyCode(formatTheme(seed))} />
  </span>;
}

/** The theme of the mode on screen: a preset, or the three values it is made of. */
export function useThemeRows(): SettingRow[] {
  const { themes } = usePreferences();
  const mode = useResolvedTheme();
  const show = useShowPreferences();
  const seed = themes[mode];
  const start = defaultPreferences.themes[mode];
  const change = (next: ThemeSeed) => show({ themes: { ...themes, [mode]: next } });
  const row = (id: string, label: string, description: string, control: ReactNode): SettingRow => ({ id, label, description, control });

  return [
    { ...row('themes', 'Color theme', `Used in ${mode} mode. ${mode === 'dark' ? 'Light' : 'Dark'} mode has its own.`, <ThemeTiles mode={mode} seed={seed} onChange={change} />),
      wide: true, reset: sameTheme(seed, start) ? undefined : () => change(start) },
    row('themeBase', 'Base color', `Surfaces, lines and grays of the color theme. It stays ${mode} in ${mode} mode.`,
      <ColorField label="Base color" value={seed.base} onChange={(base) => change({ ...seed, base })} />),
    row('themeAccent', 'Accent color', 'Main buttons, links and selected tabs.',
      <ColorField label="Accent color" value={seed.accent} onChange={(accent) => change({ ...seed, accent })} />),
    row('themeContrast', 'Contrast', 'How far text and surfaces stand apart. Text stays readable at any value.', <span className="flex items-center gap-2">
      <input type="range" aria-label="Contrast" min={0} max={100} value={seed.contrast} className="contrast-slider"
        onChange={({ target }) => change({ ...seed, contrast: target.valueAsNumber })} />
      <span aria-hidden="true" className="w-8 text-end text-xs tabular-nums text-muted">{seed.contrast}</span>
    </span>),
    row('themeShare', 'Share theme', 'Copy this color theme as text, or paste one.',
      <ShareField seed={seed} onPaste={(pasted) => {
        // Shows the pasted theme even when it belongs to the other mode.
        show({ themes: { ...themes, [pasted.mode]: pasted.seed }, ...(pasted.mode !== mode && { theme: pasted.mode }) });
      }} />),
  ];
}
