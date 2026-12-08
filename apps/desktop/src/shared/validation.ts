import { z } from 'zod';
import { SDK_VERSION } from '@yokai/sdk';
import { valid } from 'semver';

import { commandContribution, extensionId, jsonSchema, title, toolSummary, viewContribution } from '@yokai/workbench-contract';

export { commandResult, contributionId, json, message, viewContent } from '@yokai/workbench-contract';

export const manifestSchema = z.strictObject({
  sdkVersion: z.literal(SDK_VERSION),
  id: extensionId,
  name: title,
  version: z.string().max(80).refine((value) => valid(value) === value, 'Expected a semantic version'),
  main: z.string().max(240).regex(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|cjs|mjs)$/),
  contributes: z.strictObject({
    commands: z.array(commandContribution).max(32),
    views: z.array(viewContribution).max(32),
    tools: z.array(toolSummary.extend({ outputSchema: jsonSchema })).max(32),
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
