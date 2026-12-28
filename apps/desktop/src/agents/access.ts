import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { AccessLevel } from '@yokai/workbench-contract';

/** What an approval is for. Left out, it is a command or anything else. `site` lets the agent use a website for the rest of the thread. */
export type ApprovalSubject = 'plan' | 'tool' | 'site' | { edits: readonly string[] };

/** Editing these could widen what an agent may do, so Accept edits still asks. */
const protectedNames = new Set(['.git', '.claude', '.codex', '.cursor', '.grok', '.agents', '.mcp.json']);
const guarded = (relative: string) => relative.split(path.sep).some((part) => protectedNames.has(part.toLowerCase()));

/** Where a path really is, following links. Nothing when that cannot be known. */
function resolved(file: string): string | undefined {
  try {
    return realpathSync.native(file);
  } catch {
    try {
      // A link to a file that does not exist could be written through to anywhere.
      lstatSync(file);
      return;
    } catch {
      const parent = path.dirname(file);
      if (parent === file) return;
      const real = resolved(parent);
      return real && path.join(real, path.basename(file));
    }
  }
}

function inside(file: string, roots: readonly string[]) {
  // The system follows a link before `..`, so a path holding one is not judged from its text.
  if (!file || !roots[0] || file.split(/[\\/]/).includes('..')) return false;
  const requested = path.resolve(roots[0], file);
  const real = resolved(requested);
  return Boolean(real) && roots.some((root) => {
    const base = resolved(root);
    if (!base) return false;
    const relative = path.relative(base, real!);
    if (!relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === '..' || guarded(relative)) return false;
    // A protected name that is itself a link keeps its protection.
    const asked = path.relative(root, requested);
    return asked.startsWith('..') || !guarded(asked);
  });
}

/** Whether Yokai answers for the person. Auto is left to the agent, so what it still sends is asked. */
export function approvesWithoutAsking(access: AccessLevel, subject: ApprovalSubject | undefined, roots: readonly string[]) {
  // Plans are always shown, and Yokai's own extension tools ask at every level.
  if (subject === 'plan' || subject === 'tool') return false;
  if (access === 'full') return true;
  return access === 'edit' && typeof subject === 'object' && subject.edits.length > 0 &&
    subject.edits.every((file) => inside(file, roots));
}
