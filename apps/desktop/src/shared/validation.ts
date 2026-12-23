import { z } from 'zod';
import { SDK_VERSION } from '@yokai/sdk';
import { valid } from 'semver';

import { commandContribution, contributionId, extensionDescription, extensionIcon, extensionId, jsonSchema, title, toolSummary, viewContribution } from '@yokai/workbench-contract';

export { commandResult, contributionId, json, message, viewActionResult, viewContent } from '@yokai/workbench-contract';

const credentialEndpoint = z.string().max(1024).transform((value, context) => {
  const url = URL.parse(value);
  if (!url || !value.startsWith('https://') || url.username || url.password || /[?#\s\\]/.test(value)) {
    context.addIssue({ code: 'custom', message: 'Expected a fixed HTTPS URL without user information, query, or fragment' });
    return z.NEVER;
  }
  return url.href;
}).pipe(z.string().max(1024));

export const credentialParameter = /^\{([a-zA-Z][a-zA-Z0-9_]{0,31})\}$/;
const pathTemplate = z.string().max(1024).transform((value, context) => {
  const [path = '', query, extra] = value.split('?');
  const slash = path.indexOf('/', 'https://'.length);
  const origin = URL.parse(slash < 0 ? path : path.slice(0, slash));
  const segments = slash < 0 ? [] : path.slice(slash + 1).split('/');
  const fixedQuery = /^[a-zA-Z0-9._~-]+=[a-zA-Z0-9._~,-]+(?:&[a-zA-Z0-9._~-]+=[a-zA-Z0-9._~,-]+)*$/;
  if (!origin || !path.startsWith('https://') || origin.username || origin.password || /[#\s\\]/.test(value) ||
    extra !== undefined || (query !== undefined && !fixedQuery.test(query)) ||
    /[{}]/.test(path.slice(0, slash)) || !segments.some((part) => credentialParameter.test(part)) ||
    segments.some((part) => !credentialParameter.test(part) &&
      (!/^[a-zA-Z0-9._~-]+$/.test(part) || part === '.' || part === '..'))) {
    context.addIssue({ code: 'custom', message: 'Expected a fixed HTTPS origin, whole-segment path parameters and an optional literal query' });
    return z.NEVER;
  }
  return origin.origin + '/' + segments.join('/') + (query === undefined ? '' : '?' + query);
}).pipe(z.string().max(1024));

const mediaType = z.string().max(100).regex(/^(?:application|text)\/[a-z0-9.+-]+$/);

export const manifestSchema = z.strictObject({
  sdkVersion: z.literal(SDK_VERSION),
  id: extensionId,
  name: title,
  description: extensionDescription.optional(),
  icon: extensionIcon.optional(),
  version: z.string().max(80).refine((value) => valid(value) === value, 'Expected a semantic version'),
  main: z.string().max(240).regex(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|cjs|mjs)$/),
  programs: z.array(z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i)).max(8)
    .refine((names) => new Set(names).size === names.length, 'Program names must be unique').optional(),
  reviews: z.boolean().optional(),
  writes: z.boolean().optional(),
  credential: z.union([
    z.strictObject({ command: contributionId, endpoint: credentialEndpoint }),
    z.strictObject({ tool: contributionId, endpoint: pathTemplate, accept: z.strictObject({ json: mediaType, text: mediaType.optional() }) }),
  ]).optional(),
  contributes: z.strictObject({
    commands: z.array(commandContribution).max(32),
    views: z.array(viewContribution).max(32),
    tools: z.array(toolSummary.extend({ outputSchema: jsonSchema })).max(32),
  }),
}).superRefine((manifest, context) => {
  const credential = manifest.credential;
  if (credential && 'command' in credential && !manifest.contributes.commands.some(({ id }) => id === credential.command)) {
    context.addIssue({ code: 'custom', path: ['credential', 'command'], message: 'Expected a command declared by the extension' });
  }
  if (credential && 'tool' in credential &&
      !manifest.contributes.tools.some(({ id, sideEffects }) => id === credential.tool && sideEffects === 'read')) {
    context.addIssue({ code: 'custom', path: ['credential', 'tool'], message: 'Expected a read tool declared by the extension' });
  }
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
