import type { ActionId } from './actions';

/** A key combination such as `mod+shift+k`. `mod` is Command on macOS and Ctrl elsewhere. */
export type Chord = string;

export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

const codeKeys: Record<string, string> = {
  BracketLeft: '[', BracketRight: ']', Slash: '/', Backslash: '\\', Comma: ',', Period: '.', Semicolon: ';',
  Quote: "'", Backquote: '`', Minus: '-', Equal: '=', Space: 'space',
};

/** Shift and Option change `key`, so those come from the physical key. A plain letter follows the layout. */
function keyName({ key, code, altKey }: KeyPress): string | undefined {
  if (!altKey && /^[a-z]$/i.test(key)) return key.toLowerCase();
  const physical = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  if (physical) return (physical[1] ?? physical[2])!.toLowerCase();
  if (codeKeys[code]) return codeKeys[code];
  return /^(?:Enter|Backspace|Delete|Tab|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|F\d{1,2})$/.test(key)
    ? key.toLowerCase() : undefined;
}

/** The chord a key press makes, or nothing for a press that would only type or move. */
export function chordFrom(press: KeyPress, mac: boolean, action?: ActionId): Chord | undefined {
  if (!mac && press.metaKey) return undefined;
  const mod = mac ? press.metaKey : press.ctrlKey;
  const ctrl = mac && press.ctrlKey;
  if (!mod && !ctrl && !press.altKey) {
    return action === 'composer.send' && press.key === 'Enter' && !press.shiftKey ? 'enter' : undefined;
  }
  const key = keyName(press);
  if (!key) return undefined;
  return [mod && 'mod', ctrl && 'ctrl', press.altKey && 'alt', press.shiftKey && 'shift', key].filter(Boolean).join('+');
}

const reserved = new Set([
  // Editing text.
  'mod+a', 'mod+c', 'mod+v', 'mod+x', 'mod+z', 'mod+shift+z', 'mod+shift+v', 'mod+y',
  // The window and the app.
  'mod+q', 'mod+w', 'mod+shift+w', 'mod+m', 'mod+h', 'mod+alt+h', 'mod+r', 'mod+shift+r',
  'mod+=', 'mod+shift+=', 'mod+-', 'mod+0', 'mod+alt+i', 'mod+shift+i', 'mod+ctrl+f',
]);

export const isReserved = (chord: Chord) => reserved.has(chord);

const names: Record<string, string> = {
  enter: '↵', backspace: '⌫', delete: 'Del', tab: 'Tab', space: 'Space', home: 'Home', end: 'End',
  pageup: 'PgUp', pagedown: 'PgDn', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
};

/** How a chord reads: `⇧⌘K` on macOS, `Ctrl+Shift+K` elsewhere. */
export function formatChord(chord: Chord, mac: boolean): string {
  const parts = chord.split('+');
  const key = parts.at(-1)!;
  const label = names[key] ?? key.toUpperCase();
  if (mac) {
    // macOS lists modifiers in this order, whatever order they were held in.
    const marks = [['ctrl', '⌃'], ['alt', '⌥'], ['shift', '⇧'], ['mod', '⌘']] as const;
    return marks.filter(([part]) => parts.includes(part)).map(([, mark]) => mark).join('') + label;
  }
  const words = [['mod', 'Ctrl'], ['alt', 'Alt'], ['shift', 'Shift']] as const;
  return [...words.filter(([part]) => parts.includes(part)).map(([, word]) => word), label].join('+');
}

/** The `aria-keyshortcuts` spelling of a chord. */
export function ariaChord(chord: Chord, mac: boolean): string {
  const spelled: Record<string, string> = { mod: mac ? 'Meta' : 'Control', ctrl: 'Control', alt: 'Alt', shift: 'Shift', space: 'Space' };
  return chord.split('+').map((part) => spelled[part] ?? (part.length === 1 ? part.toUpperCase()
    : part.replace(/^arrow(\w)/, (_, first: string) => 'Arrow' + first.toUpperCase()).replace(/^\w/, (first) => first.toUpperCase()))).join('+');
}
