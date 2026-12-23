/** A theme is three choices. Every color in the app is worked out from them. */
export interface ThemeSeed { base: string; accent: string; contrast: number }
type Lch = readonly [l: number, c: number, h: number];

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const channels = (hex: string) => [1, 3, 5].map((at) => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}) as [number, number, number];

/** sRGB to OKLCH and back, with the matrices from Björn Ottosson's definition of OKLab. */
export function toLch(hex: string): Lch {
  const [r, g, b] = channels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, Math.hypot(x, y), Math.atan2(y, x)];
}
export function toHex([light, chroma, hue]: Lch): string {
  const L = clamp(light);
  // Too vivid for the screen at this lightness: keep the hue and give up chroma.
  for (let c = chroma; ; c = c < 0.002 ? 0 : c * 0.95) {
    const x = c * Math.cos(hue), y = c * Math.sin(hue);
    const l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3;
    const m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3;
    const s = (L - 0.0894841775 * x - 1.2914855480 * y) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
    if (c > 0 && rgb.some((value) => value < -0.0005 || value > 1.0005)) continue;
    return '#' + rgb.map((value) => {
      const v = clamp(value);
      return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0');
    }).join('');
  }
}

const luminance = (hex: string) => { const [r, g, b] = channels(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrastRatio(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
/** The same color, moved away from the ground only as far as it takes to be read on it. */
function readable(color: string, ground: string, ratio: number, dark: boolean) {
  const [start, c, h] = toLch(color);
  let l = start;
  let hex = color;
  while (contrastRatio(hex, ground) < ratio && (dark ? l < 1 : l > 0)) hex = toHex([l = clamp(l + (dark ? 0.005 : -0.005)), c, h]);
  return hex;
}

export const isDark = (seed: ThemeSeed) => toLch(seed.base)[0] < 0.6;

const tones = {
  dark: { positive: '#9abd9e', caution: '#d4b483', danger: '#ee9a93', info: '#93b4dc', violet: '#bfaee6' },
  light: { positive: '#2c6437', caution: '#765410', danger: '#ae3128', info: '#285a94', violet: '#57429c' },
};

export function createTheme(seed: ThemeSeed) {
  const dark = isDark(seed);
  const [rawL, rawC, hue] = toLch(seed.base);
  // Text cannot be read on a middling gray, and pure black or white leaves no room for the layer behind or above it.
  const base = dark ? clamp(rawL, 0.165, 0.32) : clamp(rawL, 0.9, 0.99);
  const tint = Math.min(rawC, 0.05);
  const strength = 0.55 + clamp(seed.contrast / 100) * 1.5;
  const step = (up: number, down = up) => toHex([base + strength * (dark ? up : -down), tint, hue]);

  const canvas = step(0), raised = step(0.07, 0.055);
  // Text is chosen by how well it reads on the brightest surface it sits on, not by a fixed gray.
  const reach = clamp(seed.contrast / 100);
  const text = (ratio: number) => readable(toHex([base, Math.min(tint, 0.02), hue]), raised, ratio, dark);
  const ink = text(13 + 5 * reach), subtle = text(4.6 + 2 * reach);

  const plain = toLch(seed.accent)[1] < 0.02;
  const primary = readable(seed.accent, canvas, 3, dark);
  const darkText = contrastRatio(primary, '#000000') >= contrastRatio(primary, '#ffffff');
  const onPrimary = !darkText ? '#ffffff' : contrastRatio(primary, '#111111') >= 4.5 ? '#111111' : '#000000';
  const [pl, pc, ph] = toLch(primary);
  const named = Object.fromEntries(Object.entries(tones[dark ? 'dark' : 'light']).flatMap(([name, value]) => {
    const strong = readable(value, raised, 4.5, dark);
    return [[name, strong], [`${name}-soft`, strong + (dark ? '1f' : '14')]];
  }));
  const accent = plain ? ink : readable(seed.accent, raised, 4.5, dark);

  return {
    frame: toHex([base - 0.035 * strength, tint * 1.1, hue]),
    canvas, inset: step(0.016, 0.022), sidebar: step(0.024, 0.014), panel: dark ? step(0.045) : toHex([base + 0.02, tint / 2, hue]),
    raised, selected: step(0.1, 0.085), line: step(0.065, 0.06), edge: step(0.14, 0.14), thread: step(0.14, 0.14),
    ink, muted: text(6.6 + 3 * reach), subtle,
    primary, 'primary-hover': toHex([pl + (darkText ? 0.05 : -0.05), pc, ph]), 'on-primary': onPrimary,
    accent, link: plain ? named.info! : accent,
    focus: plain ? step(0.14, 0.14) : toHex([base + (dark ? 0.2 : -0.12), Math.min(pc, 0.08), ph]),
    'focus-line': plain ? subtle : readable(seed.accent, raised, 3, dark),
    ...named,
  };
}

/** Each name is one pair, so following the system keeps the same theme. */
export const themes: { id: string; name: string; dark: ThemeSeed; light: ThemeSeed }[] = [
  { id: 'ink', name: 'Ink', dark: { base: '#131313', accent: '#ececec', contrast: 30 }, light: { base: '#fdfdfd', accent: '#262626', contrast: 30 } },
  { id: 'ruri', name: 'Ruri', dark: { base: '#10131b', accent: '#5a8dee', contrast: 30 }, light: { base: '#fbfcff', accent: '#3b6fd8', contrast: 30 } },
  { id: 'matcha', name: 'Matcha', dark: { base: '#13150e', accent: '#c5d86d', contrast: 30 }, light: { base: '#fcfdf6', accent: '#a9c043', contrast: 30 } },
  { id: 'kaki', name: 'Kaki', dark: { base: '#1b1310', accent: '#f0875a', contrast: 30 }, light: { base: '#fffaf6', accent: '#d9622f', contrast: 30 } },
  { id: 'sumire', name: 'Sumire', dark: { base: '#17131f', accent: '#a98bf0', contrast: 30 }, light: { base: '#fcfaff', accent: '#7a56d6', contrast: 30 } },
  { id: 'yoru', name: 'Yoru', dark: { base: '#0b1213', accent: '#6fd3c7', contrast: 45 }, light: { base: '#eef3f3', accent: '#14776d', contrast: 45 } },
];

export const themeText = ({ base, accent, contrast }: ThemeSeed) => `${base},${accent},${contrast}`;
export function readTheme(text: string): ThemeSeed | undefined {
  const [, base, accent, contrast] = /^\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*,\s*(\d{1,3})\s*$/i.exec(text) ?? [];
  return base && accent && Number(contrast) <= 100 ? { base: base.toLowerCase(), accent: accent.toLowerCase(), contrast: Number(contrast) } : undefined;
}
