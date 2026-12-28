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
export function pressedChord(press: KeyPress, mac: boolean): Chord | undefined {
  if (!mac && press.metaKey) return undefined;
  const mod = mac ? press.metaKey : press.ctrlKey;
  const ctrl = mac && press.ctrlKey;
  if (!mod && !ctrl && !press.altKey) return undefined;
  const key = keyName(press);
  if (!key) return undefined;
  return [mod && 'mod', ctrl && 'ctrl', press.altKey && 'alt', press.shiftKey && 'shift', key].filter(Boolean).join('+');
}
