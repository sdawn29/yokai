export type DiffLine = {
  sign: ' ' | '-' | '+';
  text: string;
  key: string;
  old?: number;
  next?: number;
  target?: number;
  change?: number;
};

export const textLines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

export function diffLines(before: string[], after: string[]) {
  const columns = after.length + 1;
  const common = new Uint16Array((before.length + 1) * columns);
  // Lines shared at the start and end need no table, which keeps a small edit to a long file cheap.
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let tail = 0;
  while (tail < before.length - start && tail < after.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  for (let index = 0; index <= tail; index++) common[(before.length - index) * columns + after.length - index] = index;
  for (let oldLine = before.length - tail - 1; oldLine >= start; oldLine--) {
    common[oldLine * columns + after.length - tail] = tail;
  }
  for (let newLine = after.length - tail - 1; newLine >= start; newLine--) {
    common[(before.length - tail) * columns + newLine] = tail;
  }
  for (let oldLine = before.length - tail - 1; oldLine >= start; oldLine--) {
    for (let newLine = after.length - tail - 1; newLine >= start; newLine--) {
      const cell = oldLine * columns + newLine;
      common[cell] = before[oldLine] === after[newLine] ? 1 + common[cell + columns + 1]!
        : Math.max(common[cell + columns]!, common[cell + 1]!);
    }
  }

  const lines: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  let change = -1;
  while (oldLine < before.length || newLine < after.length) {
    if (oldLine < before.length && before[oldLine] === after[newLine]) {
      lines.push({ sign: ' ', text: before[oldLine]!, key: `before-${oldLine}`, old: oldLine + 1, next: newLine + 1 });
      oldLine++;
      newLine++;
    } else {
      if (lines.at(-1)?.change === undefined) change++;
      if (oldLine < before.length && (newLine === after.length ||
        common[(oldLine + 1) * columns + newLine]! >= common[oldLine * columns + newLine + 1]!)) {
        lines.push({ sign: '-', text: before[oldLine]!, key: `before-${oldLine}`, old: oldLine + 1,
          target: Math.min(newLine + 1, Math.max(1, after.length)), change });
        oldLine++;
      } else {
        lines.push({ sign: '+', text: after[newLine]!, key: `after-${newLine}`, next: newLine + 1, target: newLine + 1, change });
        newLine++;
      }
    }
  }
  return { lines, changeCount: change + 1 };
}
