import { agentActivityLimits } from '@yokai/workbench-contract';

/** Keeps the end of long output, where a command reports how it went. */
export function outputTail(text: string) {
  const limit = agentActivityLimits.toolDetails;
  return text.length > limit ? `…\n${text.slice(2 - limit)}` : text;
}

/** Unchanged lines kept around the changed ones of a long file. */
const diffContext = 3;

/**
 * A diff that fits the preview. A long file is cut to the lines that differ and a little around them,
 * and `startLine` says which line of the file the preview begins at.
 */
export function windowDiff(before: string | null, after: string) {
  const limit = agentActivityLimits.toolDetails;
  let start = 0;
  if (before !== null && Math.max(before.length, after.length) > limit) {
    const previous = before.split('\n');
    const current = after.split('\n');
    const shortest = Math.min(previous.length, current.length);
    let head = 0;
    while (head < shortest && previous[head] === current[head]) head++;
    let tail = 0;
    while (tail < shortest - head && previous[previous.length - 1 - tail] === current[current.length - 1 - tail]) tail++;
    start = Math.max(0, head - diffContext);
    const cut = Math.max(0, tail - diffContext);
    const part = (lines: string[]) => lines.slice(start, lines.length - cut).join('\n') + (cut ? '\n' : '');
    before = part(previous);
    after = part(current);
  }
  const truncated = Math.max(before?.length ?? 0, after.length) > limit;
  return {
    before: before?.slice(0, limit) ?? null,
    after: after.slice(0, limit),
    ...(start > 0 && { startLine: start + 1 }),
    truncated: truncated ? true as const : undefined,
  };
}
