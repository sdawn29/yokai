/** Sent prompts, newest first, without blanks or back-to-back repeats. */
export function promptHistory(turns: readonly { prompt: string }[]): string[] {
  const out: string[] = [];
  for (const { prompt } of [...turns].reverse()) if (prompt.trim() && prompt !== out.at(-1)) out.push(prompt);
  return out;
}

/**
 * Where an arrow key takes the draft. `at` is the recalled prompt now in the field, or -1 for none.
 * History starts only from an empty field and goes on only while the recalled text is untouched,
 * so it never overwrites typing and Up and Down keep their usual job in a longer draft.
 */
export function stepHistory(prompts: readonly string[], draft: string, at: number, key: 'ArrowUp' | 'ArrowDown') {
  const browsing = at >= 0 && draft === prompts[at];
  if (!browsing && draft !== '') return undefined;
  const next = !browsing ? (key === 'ArrowUp' ? 0 : -1) : at + (key === 'ArrowUp' ? 1 : -1);
  if (next < 0 && !browsing) return undefined;
  if (next >= prompts.length) return browsing ? { at, draft } : undefined;
  return { at: next, draft: next < 0 ? '' : prompts[next]! };
}
