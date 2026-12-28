import { z } from 'zod';

const key = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const reference = /\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]{0,63})(?::-([^{}]*))?\}/g;
const credentialName = /(?:TOKEN|KEY|PASS|PASSWORD|PASSWD|SECRET|AUTH|AUTHORIZATION|CREDENTIALS?|COOKIE|PAT)$/i;
/** Settings are a plain file, so a value that looks like a credential has to be a reference to one in Keychain. */
export function mcpValueAllowed(name: string, value: string) {
  const plain = value.replace(reference, '');
  if (plain.includes('${') || /:\/\/[^/@\s]*:[^/@\s]+@/.test(plain)) return false;
  if (!credentialName.test(name)) return true;
  const found = [...value.matchAll(reference)];
  return found.length > 0 && found.every(([, , fallback]) => !fallback) && /^(?:[A-Za-z]{1,16} )?$/.test(plain);
}
const values = (name: z.ZodString) => z.record(name, z.string().max(1024).regex(/^[^\0\r\n]*$/))
  .refine(fields => Object.entries(fields).every(([key, value]) => mcpValueAllowed(key, value)));
const local = z.strictObject({
  type: z.literal('stdio').optional(),
  command: z.string().trim().min(1).max(1024).regex(/^[^\0\r\n]+$/),
  args: z.array(z.string().max(1024).regex(/^[^\0\r\n]*$/)).max(64).optional(),
  env: values(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/)).optional(),
  eager: z.boolean().optional(),
});
const oauthClient = z.strictObject({
  clientId: z.string().trim().min(1).max(512),
  issuer: z.url().max(2048).refine(value => {
    const url = URL.parse(value);
    return url?.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  }),
  clientSecret: z.string().regex(/^\$\{[A-Za-z_][A-Za-z0-9_]{0,63}\}$/).optional(),
});
export type McpOAuthClient = z.infer<typeof oauthClient>;
const http = z.strictObject({
  type: z.enum(['http', 'streamable-http', 'streamableHttp']).optional(),
  url: z.string().max(2048).refine(value => {
    try {
      const u = new URL(value);
      return !u.username && !u.password && !u.hash &&
        [...u.searchParams].every(([name, text]) => !text || !credentialName.test(name)) &&
        (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)));
    } catch { return false; }
  }),
  oauth: oauthClient.optional(),
  headers: values(z.string().regex(/^(?!(?:host|cookie|connection|content-length|transfer-encoding|proxy-authorization)$)[A-Za-z0-9-]{1,64}$/i)).optional(),
}).refine(t => !t.oauth || !t.headers);
export const mcpTransport = z.union([local, http]);
type McpTransport = z.infer<typeof mcpTransport>;
export const mcpFields = (transport: McpTransport) => ('command' in transport ? transport.env : transport.headers) ?? {};
/** The private values a server names, each once. */
export function mcpVariables(transport: McpTransport) {
  const secret = 'url' in transport ? transport.oauth?.clientSecret : undefined;
  return [...new Set([...Object.values(mcpFields(transport)), ...(secret ? [secret] : [])]
    .flatMap(value => [...value.matchAll(reference)].map(([, name]) => name!)))];
}
export function resolveMcpValue(value: string, secrets: ReadonlyMap<string, string>) {
  return value.replace(reference, (_, name: string, fallback?: string) => {
    const found = secrets.get(name) ?? fallback;
    if (found === undefined) throw new Error('Missing secret');
    return found;
  });
}
export const mcpConfig = z.strictObject({ name: key, transport: mcpTransport, project: z.uuid().optional() });
export type McpConfig = z.infer<typeof mcpConfig>;
export const mcpRecord = mcpConfig.extend({ id: z.uuid(), enabled: z.boolean(), revision: z.uuid(), oauth: z.boolean().optional() });
export type McpRecord = z.infer<typeof mcpRecord>;
const id = z.uuid();
const change = z.strictObject({ id, revision: id });
export const mcpActions = {
  mcp: {
    args: z.discriminatedUnion('action', [
      z.strictObject({ action: z.literal('list'), project: id.optional(), thread: id.optional() }),
      z.strictObject({ action: z.literal('discover') }),
      z.strictObject({ action: z.literal('save'), config: mcpConfig, previous: change.optional() }),
      change.extend({ action: z.literal('toggle'), enabled: z.boolean().nullable(), project: id.optional(), thread: id.optional() }),
      change.extend({ action: z.enum(['remove', 'test', 'login', 'logout', 'secret']), variable: z.string().max(64).optional() }),
    ]),
    result: z.strictObject({
      servers: z.array(mcpRecord.extend({ effective: z.boolean(), overridden: z.boolean(), tools: z.array(z.string().max(128)).max(512),
        status: z.string().max(200), signIn: z.boolean().optional() })).max(64),
      found: z.array(mcpConfig).max(64),
      summaries: z.array(z.strictObject({ id, name: key, effective: z.boolean(), status: z.string().max(200),
        signIn: z.boolean().optional() })).max(64).optional(),
    }),
  },
};
