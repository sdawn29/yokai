import path from 'node:path';
import { z } from 'zod';
import { agentActivityLimits } from '@yokai/workbench-contract';
import { lineChanges } from './line-diff';

const diffContent = z.object({
  type: z.literal('diff'), path: z.string().min(1).max(1024), oldText: z.string().nullish(), newText: z.string(),
});

/** `null` is a file that is not there. */
interface File { before: string | null; after: string | null }

const context = 3;
/** The most file text kept for one turn. */
const keptLimit = 4 * 1024 * 1024;

function lines(text: string | null) {
  if (!text) return [];
  const all = text.split('\n');
  return text.endsWith('\n') ? all.slice(0, -1) : all;
}

function render(file: string, { before, after }: File) {
  if (before === after) return;
  const quoted = (side: string) => JSON.stringify(`${side}/${file}`);
  const header = `diff --git ${quoted('a')} b/${file}`;
  const a = lines(before), b = lines(after);
  const changes = lineChanges(a, b);
  if (!changes.length) {
    // An empty file was made or removed. Any other difference is only in line endings.
    if (before !== null && after !== null) return;
    return `${header}\n${before === null ? 'new' : 'deleted'} file mode 100644`;
  }
  const groups: (typeof changes)[] = [];
  for (const change of changes) {
    const last = groups.at(-1)?.at(-1);
    if (last && change.before - (last.before + last.removed) <= context * 2) groups.at(-1)!.push(change);
    else groups.push([change]);
  }
  const hunks = groups.map((group) => {
    const first = group[0]!;
    const lead = Math.min(context, first.before);
    let from = first.before - lead;
    const rows: string[] = [];
    const starts = { before: from, after: first.after - lead };
    for (const change of group) {
      rows.push(...a.slice(from, change.before).map((text) => ` ${text}`),
        ...a.slice(change.before, change.before + change.removed).map((text) => `-${text}`),
        ...b.slice(change.after, change.after + change.added).map((text) => `+${text}`));
      from = change.before + change.removed;
    }
    rows.push(...a.slice(from, from + context).map((text) => ` ${text}`));
    const count = (sign: string) => rows.filter((row) => !row.startsWith(sign)).length;
    const oldCount = count('+'), newCount = count('-');
    return [`@@ -${oldCount ? starts.before + 1 : starts.before},${oldCount} +${newCount ? starts.after + 1 : starts.after},${newCount} @@`, ...rows].join('\n');
  });
  return [header, `--- ${before === null ? '/dev/null' : quoted('a')}`, `+++ ${after === null ? '/dev/null' : quoted('b')}`, ...hunks].join('\n');
}

/**
 * One turn's changes as a unified diff. Cursor sends each file whole, before and after an edit, so the diff runs
 * from how the turn found a file to how it left it. Changes made by shell commands are not reported.
 */
export class CursorTurnDiff {
  private readonly files = new Map<string, File>();

  constructor(private readonly workspace: string, private readonly ignored: string) {}

  /** Returns the turn's diff after a finished edit, `null` once it is too large to keep, or nothing to report. */
  add(_toolCallId: string, content: readonly unknown[], deleted = false): string | null | undefined {
    let changed = false;
    for (const item of content) {
      const diff = diffContent.safeParse(item).data;
      // Cursor keeps its plans in its own folder. Those are not the person's files.
      if (!diff || !path.relative(this.ignored, path.resolve(this.workspace, diff.path)).startsWith('..')) continue;
      const relative = path.relative(this.workspace, path.resolve(this.workspace, diff.path));
      const name = (relative.startsWith('..') || path.isAbsolute(relative) ? diff.path : relative).split(path.sep).join('/');
      const known = this.files.get(name);
      this.files.set(name, { before: known ? known.before : diff.oldText ?? null, after: deleted ? null : diff.newText });
      changed = true;
    }
    if (!changed) return;
    let kept = 0;
    for (const { before, after } of this.files.values()) kept += (before?.length ?? 0) + (after?.length ?? 0);
    if (kept > keptLimit) return null;
    const text = [...this.files].flatMap(([name, file]) => render(name, file) ?? []).join('\n');
    return text.length > agentActivityLimits.turnDiff ? null : text;
  }
}
