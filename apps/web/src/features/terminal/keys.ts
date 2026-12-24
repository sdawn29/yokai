/** What the keys a phone's keyboard lacks send to the shell. */
export const terminalKeys = ['escape', 'tab', 'left', 'up', 'down', 'right'] as const;
export type TerminalKey = typeof terminalKeys[number];

const arrows = { up: 'A', down: 'B', right: 'C', left: 'D' } as const;

/** Full-screen programs ask for the other form of the arrows. */
export function keyData(key: TerminalKey, applicationCursor: boolean) {
  if (key === 'escape') return '\x1b';
  if (key === 'tab') return '\t';
  return `\x1b${applicationCursor ? 'O' : '['}${arrows[key]}`;
}

/** The character typed with Ctrl held, where the terminal has one for it. */
export function withCtrl(data: string) {
  return /^[a-z@[\\\]^_]$/i.test(data) ? String.fromCharCode(data.toUpperCase().charCodeAt(0) & 31) : data;
}
