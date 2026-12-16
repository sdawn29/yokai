import path from 'node:path';
import { z } from 'zod';
import { agentActivityLimits } from '@yokai/workbench-contract';

const line = z.number().int().positive().optional().catch(undefined);
const diffContent = z.object({
  type: z.literal('diff'),
  path: z.string().min(1).max(1024),
  oldText: z.string().nullish(),
  newText: z.string(),
  _meta: z.object({
    old_line: line,
    new_line: line,
    details: z.array(z.object({
      old_string: z.string(), new_string: z.string(), old_line: line, new_line: line, line_prefix: z.string().optional(),
    })).max(256).optional().catch(undefined),
  }).nullish(),
});

interface Hunk { before: string[]; after: string[]; oldLine: number; newLine: number }

function lines(text: string) {
  if (!text) return [];
  const all = text.split('\n');
  return text.endsWith('\n') ? all.slice(0, -1) : all;
}

/**
 * The edits of one turn as a unified diff, one hunk per edit in the order they were made. Grok Build sends the
 * replaced text, not a diff of the whole file, so two edits to one place both show and shell changes do not.
 */
export class GrokTurnDiff {
  private readonly calls = new Map<string, { file: string; hunks: Hunk[] }[]>();
  private size = 0;

  constructor(private readonly workspace: string, private readonly ignored: string) {}

  /** Returns the turn's diff after a finished edit, `null` once it is too large to keep, or nothing to report. */
  add(toolCallId: string, content: readonly unknown[]): string | null | undefined {
    const files = content.flatMap((item) => {
      const diff = diffContent.safeParse(item).data;
      // Grok Build keeps its plan and notes in its own folder. Those are not the person's files.
      if (!diff || !path.relative(this.ignored, path.resolve(this.workspace, diff.path)).startsWith('..')) return [];
      const meta = diff._meta;
      const hunks: Hunk[] = meta?.details?.length
        ? meta.details.map((edit) => ({
          before: lines(edit.old_string && (edit.line_prefix ?? '') + edit.old_string),
          after: lines(edit.new_string && (edit.line_prefix ?? '') + edit.new_string),
          oldLine: edit.old_line ?? 1, newLine: edit.new_line ?? 1,
        }))
        : [{ before: lines(diff.oldText ?? ''), after: lines(diff.newText), oldLine: meta?.old_line ?? 1, newLine: meta?.new_line ?? 1 }];
      const relative = path.relative(this.workspace, path.resolve(this.workspace, diff.path));
      const file = relative.startsWith('..') || path.isAbsolute(relative) ? diff.path : relative;
      return [{ file: file.split(path.sep).join('/'), hunks: hunks.filter(({ before, after }) => before.length || after.length) }];
    }).filter(({ hunks }) => hunks.length);
    if (!files.length) return;
    this.size += JSON.stringify(files).length;
    if (this.size > agentActivityLimits.turnDiff) return null;
    this.calls.set(toolCallId, files);
    return this.render();
  }

  private render() {
    const files = new Map<string, Hunk[]>();
    for (const { file, hunks } of [...this.calls.values()].flat()) files.set(file, [...(files.get(file) ?? []), ...hunks]);
    const text = [...files].map(([file, hunks]) => {
      const headers = new Set<string>();
      const body = hunks.map(({ before, after, oldLine, newLine }, index) => {
        let header = `@@ -${before.length ? oldLine : oldLine - 1},${before.length} +${after.length ? newLine : newLine - 1},${after.length} @@`;
        // The view keys each hunk by its header, so a repeated place needs telling apart.
        if (headers.has(header)) header += ` edit ${index + 1}`;
        headers.add(header);
        return [header, ...before.map((text) => `-${text}`), ...after.map((text) => `+${text}`)].join('\n');
      });
      const quoted = (side: string) => JSON.stringify(`${side}/${file}`);
      return [`diff --git ${quoted('a')} b/${file}`, `--- ${quoted('a')}`, `+++ ${quoted('b')}`, ...body].join('\n');
    }).join('\n');
    return text.length > agentActivityLimits.turnDiff ? null : text;
  }
}
