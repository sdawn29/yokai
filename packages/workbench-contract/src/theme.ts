import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/);
/** A theme is three choices. Every color in the app is worked out from them. */
export const themeSeed = z.strictObject({ base: hexColor, accent: hexColor, contrast: z.number().int().min(0).max(100) });
export type ThemeSeed = z.infer<typeof themeSeed>;
export type ThemeMode = 'dark' | 'light';
type Lch = readonly [lightness: number, chroma: number, hue: number];

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

function channels(hex: string) {
  return [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

/** sRGB to OKLCH and back, with the matrices of the CSS Color 4 definition (https://bottosson.github.io/posts/oklab/). */
export function toLch(hex: string): Lch {
  const [r, g, b] = channels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, Math.hypot(x, y), Math.atan2(y, x)];
}

export function toHex([lightness, chroma, hue]: Lch): string {
  const L = clamp(lightness);
  // Too vivid for the screen at this lightness: keep the hue and give up chroma.
  for (let c = chroma; ; c = c < 0.002 ? 0 : c * 0.95) {
    const x = c * Math.cos(hue), y = c * Math.sin(hue);
    const l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3;
    const m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3;
    const s = (L - 0.0894841775 * x - 1.2914855480 * y) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ];
    if (c > 0 && rgb.some((value) => value < -0.0005 || value > 1.0005)) continue;
    return '#' + rgb.map((value) => {
      const v = clamp(value);
      return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0');
    }).join('');
  }
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio, from 1 to 21. */
export function contrastRatio(a: string, b: string) {
  const one = luminance(a), two = luminance(b);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

/** The same color, moved away from the ground only as far as it takes to be read on it. */
export function readableOn(ground: string, color: string, mode: ThemeMode, ratio = 4.5) {
  const [start, chroma, hue] = toLch(color);
  const dark = mode === 'dark';
  let lightness = start;
  let hex = color;
  while (contrastRatio(hex, ground) < ratio && (dark ? lightness < 1 : lightness > 0)) {
    lightness = clamp(lightness + (dark ? 0.005 : -0.005));
    hex = toHex([lightness, chroma, hue]);
  }
  return hex;
}

/** State colors and code colors keep their hue in every theme. Code is Catppuccin Mocha and Latte. */
const tones = {
  dark: { positive: '#9abd9e', caution: '#d4b483', danger: '#ee9a93', info: '#93b4dc', violet: '#bfaee6' },
  light: { positive: '#2c6437', caution: '#765410', danger: '#ae3128', info: '#285a94', violet: '#57429c' },
};
const syntax = {
  dark: { keyword: '#cba6f7', string: '#a6e3a1', number: '#fab387', title: '#89b4fa', type: '#f9e2af', attr: '#89dceb',
    variable: '#eba0ac', tag: '#f38ba8', meta: '#f5c2e7', operator: '#94e2d5', comment: '#9399b2' },
  light: { keyword: '#8839ef', string: '#2f7d1f', number: '#b4540a', title: '#1e5fd9', type: '#8f6400', attr: '#04737f',
    variable: '#b0303f', tag: '#c00f36', meta: '#a83d8c', operator: '#0f7a70', comment: '#6c6f85' },
};

const mapColors = <K extends string>(colors: Record<K, string>, change: (color: string) => string) =>
  Object.fromEntries(Object.entries<string>(colors).map(([name, color]) => [name, change(color)])) as Record<K, string>;

/** Works out every color of a theme. `colors` are the `--color-*` tokens and `syntax` the `--syntax-*` ones. */
export function createTheme(seed: ThemeSeed, mode: ThemeMode) {
  const dark = mode === 'dark';
  const [lightness, chroma, hue] = toLch(seed.base);
  // Text cannot be read on a middling gray, and pure black leaves no room for a layer to stand apart.
  const base = dark ? clamp(lightness, 0.165, 0.32) : clamp(lightness, 0.9, 0.99);
  const tint = Math.min(chroma, 0.05);
  const reach = seed.contrast / 100;
  const strength = 0.55 + reach * 1.5;
  const step = (up: number, down: number) => toHex([base + strength * (dark ? up : -down), tint, hue]);

  const canvas = step(0, 0), raised = step(0.096, 0.048), edge = step(0.171, 0.143);
  // Text is chosen by how well it reads on the fill hardest to read it on, not by a fixed gray.
  const text = (ratio: number) => readableOn(raised, toHex([base, Math.min(tint, 0.02), hue]), mode, ratio);
  const ink = text(12.5 + 5 * reach), muted = text(6.5 + 3 * reach), subtle = text(4.6 + 1.2 * reach);

  // An accent with no color of its own, as in Ink, stays out of links and focus.
  const plain = toLch(seed.accent)[1] < 0.02;
  const primary = readableOn(canvas, seed.accent, mode, 3);
  const [fill, vivid, accentHue] = toLch(primary);
  const darkText = contrastRatio(primary, '#000000') >= contrastRatio(primary, '#ffffff');
  const tone = mapColors(tones[mode], (color) => readableOn(raised, color, mode));
  const soft = (color: string) => color + (dark ? '1f' : '14');
  const accent = plain ? ink : readableOn(raised, seed.accent, mode);

  return {
    mode,
    colors: {
      canvas, inset: step(0.014, 0.032), sidebar: step(0.032, 0.026), panel: dark ? step(0.054, 0) : toHex([base + 0.02, tint / 2, hue]),
      raised, selected: step(0.133, 0.075), line: step(0.113, 0.069), edge, thread: edge,
      ink, muted, subtle,
      primary, 'primary-hover': toHex([fill + (darkText ? 0.05 : -0.05), vivid, accentHue]),
      'on-primary': !darkText ? '#ffffff' : contrastRatio(primary, '#111111') >= 4.5 ? '#111111' : '#000000',
      accent, link: plain ? tone.info : accent,
      focus: plain ? edge : toHex([base + (dark ? 0.2 : -0.12), Math.min(vivid, 0.08), accentHue]),
      'focus-line': plain ? subtle : readableOn(raised, seed.accent, mode, 3),
      ...tone, 'positive-soft': soft(tone.positive), 'caution-soft': soft(tone.caution), 'danger-soft': soft(tone.danger),
      'info-soft': soft(tone.info), 'violet-soft': soft(tone.violet),
    },
    syntax: mapColors(syntax[mode], (color) => readableOn(raised, color, mode)),
  };
}
export type Theme = ReturnType<typeof createTheme>;

/** Each name is one pair, so following the system keeps the same theme. */
export const themePresets: readonly { id: string; name: string; dark: ThemeSeed; light: ThemeSeed }[] = [
  { id: 'ink', name: 'Ink', dark: { base: '#0f0f0f', accent: '#ececec', contrast: 30 }, light: { base: '#fbfbfb', accent: '#262626', contrast: 30 } },
  { id: 'ruri', name: 'Ruri', dark: { base: '#0d0f14', accent: '#5a8dee', contrast: 30 }, light: { base: '#f9fafc', accent: '#3b6fd8', contrast: 30 } },
  { id: 'matcha', name: 'Matcha', dark: { base: '#0f100c', accent: '#c5d86d', contrast: 30 }, light: { base: '#fafbf6', accent: '#a9c043', contrast: 30 } },
  { id: 'kaki', name: 'Kaki', dark: { base: '#15100d', accent: '#f0875a', contrast: 30 }, light: { base: '#fffaf6', accent: '#d9622f', contrast: 30 } },
  { id: 'sumire', name: 'Sumire', dark: { base: '#13101a', accent: '#a98bf0', contrast: 30 }, light: { base: '#fcfaff', accent: '#7a56d6', contrast: 30 } },
  { id: 'yoru', name: 'Yoru', dark: { base: '#0b1213', accent: '#6fd3c7', contrast: 45 }, light: { base: '#eef3f3', accent: '#14776d', contrast: 45 } },
];

export const sameTheme = (a: ThemeSeed, b: ThemeSeed) => a.base === b.base && a.accent === b.accent && a.contrast === b.contrast;

/** A theme as one line of text to share, such as `#0f0f0f,#ececec,30`. */
export const formatTheme = ({ base, accent, contrast }: ThemeSeed) => `${base},${accent},${contrast}`;

/** Reads shared text. Its base says whether it is a dark or a light theme. */
export function parseTheme(text: string): { mode: ThemeMode; seed: ThemeSeed } | undefined {
  const [base, accent, contrast, ...rest] = text.toLowerCase().split(',').map((part) => part.trim());
  if (rest.length > 0 || !contrast || !/^\d+$/.test(contrast)) return undefined;
  const { data: seed } = themeSeed.safeParse({ base, accent, contrast: Number(contrast) });
  return seed && { mode: toLch(seed.base)[0] < 0.6 ? 'dark' : 'light', seed };
}
