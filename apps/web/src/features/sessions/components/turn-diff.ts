import type { DiffLine } from './tool-diff';

export type TurnPatch = {
  path: string;
  status: 'A' | 'D' | 'M';
  added: number;
  removed: number;
  hunks: { key: string; lines: DiffLine[] }[];
  metadata: string[];
};

function filename(value: string) {
  const name = value.split('\t')[0]!;
  if (name === '/dev/null') return '';
  if (name.startsWith('"')) {
    try {
      const decoded: unknown = JSON.parse(name);
      if (typeof decoded === 'string') return decoded.replace(/^[ab]\//, '');
    } catch { return name; }
  }
  return name.replace(/^[ab]\//, '');
}

// An empty snapshot means all edits were reverted. Undefined falls back to tool previews.
export function turnPatches(diff?: string | null): TurnPatch[] | undefined {
  if (diff == null) return;
  if (!diff.trim()) return [];
  const files: TurnPatch[] = [];
  const paths = new Set<string>();
  let file: TurnPatch | undefined;
  let old = 0, next = 0, left = 0, right = 0;
  let previous: string | undefined;
  let rows = 0;
  let header: string | undefined;
  let metadata: string[] = [];
  function save(entry: TurnPatch) {
    if (!entry.path || entry.path.includes('\0') || entry.path.length > 1024 || paths.has(entry.path) || files.length >= 128) return false;
    paths.add(entry.path);
    files.push(entry);
    return true;
  }
  function finishFile() {
    if (previous !== undefined || left || right) return false;
    if (!header || file) return true;
    const names = /^diff --git (.+) (b\/.+)$/.exec(header);
    const rename = metadata.find((line) => line.startsWith('rename to '));
    if (!names || !metadata.length) return false;
    const status = metadata.some((line) => line.startsWith('new file')) ? 'A'
      : metadata.some((line) => line.startsWith('deleted file')) ? 'D' : 'M';
    return save({ path: rename?.slice(10) ?? filename(names[2]!), status, added: 0, removed: 0, hunks: [], metadata });
  }
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('\\ No newline at end of file')) continue;
    if (file && (left || right)) {
      const sign = line[0];
      if (sign !== '-' && sign !== '+' && sign !== ' ') return;
      if (sign !== '+' && --left < 0 || sign !== '-' && --right < 0) return;
      if (sign === '+') file.added++;
      if (sign === '-') file.removed++;
      if (++rows > 4000) return;
      file.hunks.at(-1)!.lines.push({ key: String(rows), sign, text: line.slice(1),
        old: sign === '+' ? undefined : old++, next: sign === '-' ? undefined : next++ });
    } else if (line.startsWith('diff --git ')) {
      if (!finishFile()) return;
      header = line;
      metadata = [];
      file = undefined;
    } else if (line.startsWith('--- ')) {
      if (previous !== undefined) return;
      previous = filename(line.slice(4));
    } else if (line.startsWith('+++ ') && previous !== undefined) {
      const current = filename(line.slice(4));
      const path = current || previous;

      file = { path, status: !current ? 'D' : !previous ? 'A' : 'M', added: 0, removed: 0, hunks: [],
        metadata: previous && current && previous !== current ? [`Renamed from ${previous}`] : [] };
      if (!save(file)) return;
      previous = undefined;
    } else if (line.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (!file || !match) return;
      old = Number(match[1]);
      left = Number(match[2] ?? 1);
      next = Number(match[3]);
      right = Number(match[4] ?? 1);
      if (![old, left, next, right].every(Number.isSafeInteger) || !(left || right)) return;
      file.hunks.push({ key: line, lines: [] });
    } else if (/^(new file mode |deleted file mode |old mode |new mode |rename (from|to) |Binary files )/.test(line)) {
      if (metadata.length >= 8) return;
      metadata.push(line);
    } else if (line && !/^(index |similarity index )/.test(line)) return;
  }
  if (!finishFile() || !files.length) return;
  return files;
}
