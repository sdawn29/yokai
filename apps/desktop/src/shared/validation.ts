import { z } from 'zod';
import { SDK_VERSION } from '@yokai/sdk';
import { valid } from 'semver';

export const extensionId = z.string().max(80).regex(/^[a-z0-9-]+\.[a-z0-9-]+$/);
export const contributionId = z.string().max(120).regex(/^[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+(?:\.[a-z0-9-]+)*$/);
export const title = z.string().trim().min(1).max(120);
export const message = z.string().max(4096);
export const json = z.json();
const schema = z.union([z.boolean(), z.record(z.string(), json)]);
const commandShape = { id: contributionId, title };

export const manifestSchema = z.strictObject({
  sdkVersion: z.literal(SDK_VERSION),
  id: extensionId,
  name: title,
  version: z.string().max(80).refine((value) => valid(value) === value, 'Expected a semantic version'),
  main: z.string().max(240).regex(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|cjs|mjs)$/),
  contributes: z.strictObject({
    commands: z.array(z.strictObject(commandShape)).max(32),
    views: z.array(z.strictObject({ ...commandShape, location: z.enum(['sidebar', 'main']) })).max(32),
    tools: z.array(z.strictObject({
      ...commandShape,
      description: message,
      inputSchema: schema,
      outputSchema: schema,
      sideEffects: z.enum(['none', 'read', 'write']),
    })).max(32),
  }),
}).superRefine((manifest, context) => {
  const seen = new Set<string>();
  for (const [kind, entries] of Object.entries(manifest.contributes)) {
    for (const [index, { id }] of entries.entries()) {
      const path = ['contributes', kind, index, 'id'];
      if (!id.startsWith(manifest.id + '.') || seen.has(id)) {
        context.addIssue({ code: 'custom', path, message: 'Expected a unique ID within the extension namespace' });
      }
      seen.add(id);
    }
  }
});

export const commandResult = z.strictObject({ message });
export const viewContent = z.strictObject({
  blocks: z.array(z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('text'), text: message }),
    z.strictObject({ type: z.literal('command'), commandId: contributionId, label: title }),
  ])).max(24),
});

export function fitsJsonBudget(value: unknown, maxBytes = 65_536): boolean {
  // Check size and depth before recursive schema parsing. Reject cycles and exotic values.
  const pending = [{ value, depth: 0 }];
  let size = 0;
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || node.depth > 32) return false;
    const { value, depth } = node;
    size += 4;
    if (typeof value === 'string') size += Buffer.byteLength(value);
    else if (typeof value === 'number') {
      if (!Number.isFinite(value)) return false;
      size += 24;
    } else if (value !== null && typeof value === 'object') {
      const prototype: unknown = Object.getPrototypeOf(value);
      if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return false;
      const entries = Object.entries(value);
      if (entries.length * 4 > maxBytes - size) return false;
      for (const [key, child] of entries) {
        size += Buffer.byteLength(key);
        pending.push({ value: child, depth: depth + 1 });
      }
    } else if (value !== null && typeof value !== 'boolean') return false;
    if (size > maxBytes) return false;
  }
  return true;
}
