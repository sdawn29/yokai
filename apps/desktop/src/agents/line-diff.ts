/** One change between two lists of lines: `removed` lines at `before`, replaced by `added` lines at `after`. */
export interface LineChange { before: number; after: number; removed: number; added: number }

/** Past this many differing lines the whole differing stretch is replaced, rather than matched line by line. */
const maxEdits = 2000;

/** Myers' shortest edit script, as runs of removed and added lines. */
function edits(a: readonly string[], b: readonly string[]): LineChange[] {
  const limit = Math.min(a.length + b.length, maxEdits);
  const trace: Int32Array[] = [];
  const reach = new Int32Array(2 * limit + 3);
  const at = (k: number) => k + limit + 1;
  for (let d = 0; d <= limit; d++) {
    trace.push(reach.slice(at(-d - 1), at(d + 1) + 1));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && reach[at(k - 1)]! < reach[at(k + 1)]!) ? reach[at(k + 1)]! : reach[at(k - 1)]! + 1;
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) { x++; y++; }
      reach[at(k)] = x;
      if (x < a.length || y < b.length) continue;
      return walk(trace, a.length, b.length);
    }
  }
  return [{ before: 0, after: 0, removed: a.length, added: b.length }];
}

function walk(trace: readonly Int32Array[], x: number, y: number) {
  const changes: LineChange[] = [];
  for (let d = trace.length - 1; d > 0; d--) {
    const reach = trace[d]!;
    // The snapshot for step `d` runs from diagonal -d-1 to d+1.
    const value = (k: number) => reach[k + d + 1]!;
    const k = x - y;
    const down = k === -d || (k !== d && value(k - 1) < value(k + 1));
    const previousK = down ? k + 1 : k - 1;
    const previousX = value(previousK);
    const previousY = previousX - previousK;
    const before = previousX, after = previousY;
    const next = changes[0];
    const removed = down ? 0 : 1;
    const added = down ? 1 : 0;
    if (next && next.before === before + removed && next.after === after + added) {
      changes[0] = { before, after, removed: next.removed + removed, added: next.added + added };
    } else changes.unshift({ before, after, removed, added });
    x = previousX;
    y = previousY;
  }
  return changes;
}

export function lineChanges(a: readonly string[], b: readonly string[]): LineChange[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  if (start === endA && start === endB) return [];
  return edits(a.slice(start, endA), b.slice(start, endB))
    .map((change) => ({ ...change, before: change.before + start, after: change.after + start }));
}

/** The lines of a file's text. A newline at the end does not start another. */
export function textLines(text: string | null) {
  if (!text) return [];
  const all = text.split('\n');
  return text.endsWith('\n') ? all.slice(0, -1) : all;
}
