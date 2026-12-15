import type { RequestPermissionRequest } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };

type ToolCall = RequestPermissionRequest['toolCall'];

function collectStrings(value: unknown, into: Set<string>) {
  if (typeof value === 'string') into.add(value);
  else if (value && typeof value === 'object') Object.values(value).forEach((item) => collectStrings(item, into));
  return into;
}

/** Real line breaks for reading. An even run of backslashes before `n` is a literal backslash, and stays. */
export const readableJson = (value: unknown) => JSON.stringify(value, null, 2).replace(/(?<!\\)((?:\\\\)*)\\n/g, '$1\n');

/** What the approval card shows: the exact request, without the text an agent sends a second time as a diff. */
export function approvalDetails({ title, name, kind, rawInput, content, locations }: ToolCall): { details: string; kind?: 'plan' } {
  const plan = kind === 'switch_mode' && rawInput && typeof rawInput === 'object' && 'plan' in rawInput ? rawInput.plan : undefined;
  if (typeof plan === 'string' && plan.trim()) return { details: plan, kind: 'plan' };

  const inInput = collectStrings(rawInput, new Set());
  // A diff is a repeat only if the request already names its file and holds its text.
  const extra = content?.filter((item) => item.type !== 'diff' || !inInput.has(item.newText) ||
    (item.oldText != null && !inInput.has(item.oldText)) ||
    !(inInput.has(item.path) || locations?.some(({ path }) => path === item.path)));
  return { details: readableJson({ title, name, kind, input: rawInput, locations, content: extra?.length ? extra : undefined }) };
}
