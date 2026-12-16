import { createHash } from 'node:crypto';
import { json, YokaiError } from '@yokai/workbench-contract';
import type { ExtensionCredential, Json } from '@yokai/sdk';
import type { CredentialFormat } from '../shared/rpc';
import { credentialParameter, fitsJsonBudget } from '../shared/validation';

const bearer = /^[A-Za-z0-9._~+/-]{8,2048}={0,4}(?![\s\S])/;
const commandResponseLimit = 16 * 1024;
const toolJsonLimit = 96 * 1024;
const toolTextLimit = 60 * 1024;

export type CredentialScope = ExtensionCredential & {
  extensionId: string;
  root: string;
};

export interface CredentialStore {
  read(account: string, signal: AbortSignal): Promise<string | null>;
  save(account: string, token: string): Promise<void>;
  remove(account: string): Promise<void>;
}

function accountFor(scope: CredentialScope) {
  const key = 'command' in scope
    ? [scope.extensionId, scope.root, scope.command, scope.endpoint]
    : [scope.extensionId, scope.root, scope.tool, scope.endpoint, scope.accept];
  return createHash('sha256').update(JSON.stringify(key)).digest('hex');
}

function resolveEndpoint(scope: CredentialScope, input: Json | undefined) {
  if ('command' in scope) return scope.endpoint;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new YokaiError('INVALID_INPUT', 'This authenticated tool requires an object input.');
  }
  const [path = '', query] = scope.endpoint.split('?');
  const resolved = path.split('/').map((segment) => {
    const name = credentialParameter.exec(segment)?.[1];
    if (!name) return segment;
    const value = Object.hasOwn(input, name) ? input[name] : undefined;
    if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
    if (typeof value === 'string' && /^[a-zA-Z0-9._~-]{1,100}(?![\s\S])/.test(value) &&
      value !== '.' && value !== '..') return value;
    throw new YokaiError('INVALID_INPUT', `Invalid authenticated path parameter: ${name}.`);
  }).join('/');
  return resolved + (query === undefined ? '' : '?' + query);
}

async function readBody(response: Response, limit: number) {
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) throw new YokaiError('INVALID_OUTPUT', 'Credential response exceeds its size limit.');
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    throw new YokaiError('INVALID_OUTPUT', 'Credential endpoint returned invalid UTF-8.');
  }
}

async function readResponse(response: Response, token: string, format: CredentialFormat, accept: string, limit: number): Promise<Json> {
  const type = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  const validType = format === 'json' ? type === 'application/json' || (accept !== 'application/json' && type?.endsWith('+json'))
    : type === accept || type === 'text/plain';
  if (!validType) {
    await response.body?.cancel().catch(() => {});
    throw new YokaiError('INVALID_OUTPUT', `Credential endpoint returned an unexpected ${format} media type.`);
  }
  const body = await readBody(response, limit);
  if (body.includes(token)) throw new YokaiError('INVALID_OUTPUT', 'Credential endpoint reflected the token.');
  if (format === 'text') return body;

  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    throw new YokaiError('INVALID_OUTPUT', 'Credential endpoint returned malformed JSON.');
  }
  const result = fitsJsonBudget(parsed, limit) && json.safeParse(parsed);
  if (!result || !result.success || JSON.stringify(result.data).includes(token)) {
    throw new YokaiError('INVALID_OUTPUT', 'Credential endpoint returned an unsafe or oversized result.');
  }
  return result.data;
}

export class CredentialBroker {
  private readonly updating = new Set<string>();
  private readonly requests = new Map<string, AbortController>();
  private readonly credentialVersions = new Map<string, number>();
  private readonly invocationVersions = new WeakMap<AbortSignal, number>();

  constructor(
    private readonly store: CredentialStore,
    private readonly fetchEndpoint: typeof fetch = fetch,
  ) {}

  async update(scope: CredentialScope, token: string | null) {
    if (token !== null && !bearer.test(token)) {
      throw new YokaiError('INVALID_INPUT', 'Enter a bearer token between 8 and 2052 characters.');
    }
    const account = accountFor(scope);
    if (this.updating.has(account)) throw new YokaiError('BUSY', 'A credential update is in progress.');
    this.updating.add(account);
    this.credentialVersions.set(account, (this.credentialVersions.get(account) ?? 0) + 1);
    this.requests.get(account)?.abort();
    try {
      if (token === null) await this.store.remove(account);
      else await this.store.save(account, token);
    } catch {
      throw new YokaiError('INTERNAL', 'Could not update the credential in macOS Keychain.');
    } finally {
      this.updating.delete(account);
    }
  }

  /** Whether a token is saved. The token itself stays in the store. */
  async has(scope: CredentialScope) {
    return await this.store.read(accountFor(scope), AbortSignal.timeout(3_500)).catch(() => null) !== null;
  }

  async get(scope: CredentialScope, parent: AbortSignal, format: CredentialFormat = 'json', input?: Json): Promise<Json> {
    if ('command' in scope && format !== 'json') throw new YokaiError('FORBIDDEN', 'This command requests JSON only.');
    const accept = 'command' in scope ? 'application/json' : scope.accept[format];
    if (!accept) throw new YokaiError('FORBIDDEN', 'This tool has no grant for that response format.');
    const endpoint = resolveEndpoint(scope, input);
    const limit = 'command' in scope ? commandResponseLimit : format === 'text' ? toolTextLimit : toolJsonLimit;
    const account = accountFor(scope);
    parent.throwIfAborted();
    if (this.updating.has(account) || this.requests.has(account)) {
      throw new YokaiError('BUSY', 'A credential operation is in progress.');
    }
    const version = this.credentialVersions.get(account) ?? 0;
    if ('tool' in scope) {
      const prior = this.invocationVersions.get(parent);
      if (prior !== undefined && prior !== version) {
        throw new YokaiError('CANCELLED', 'The token changed during this request. Run the tool again.');
      }
      this.invocationVersions.set(parent, version);
    }
    const controller = new AbortController();
    const deadline = AbortSignal.timeout(3_500);
    const signal = AbortSignal.any([parent, deadline, controller.signal]);
    this.requests.set(account, controller);
    try {
      const token = await this.store.read(account, signal);
      signal.throwIfAborted();
      if (token === null) throw new YokaiError('NOT_FOUND', 'Set a token on the extension page first.');
      if (!bearer.test(token)) throw new YokaiError('INVALID_INPUT', 'Replace the saved token on the extension page.');
      const response = await this.fetchEndpoint(endpoint, {
        method: 'GET', redirect: 'error', credentials: 'omit', signal,
        headers: { Accept: accept, Authorization: `Bearer ${token}`, 'User-Agent': 'Yokai' },
      });
      if (!response.ok || ('tool' in scope && response.status !== 200)) {
        await response.body?.cancel().catch(() => {});
        if (response.status === 429 || (response.status === 403 &&
            (response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining') === '0'))) {
          throw new YokaiError('BUSY', 'The credential endpoint rate limit was reached. Try again later.');
        }
        if (response.status === 401 || response.status === 403) {
          throw new YokaiError('FORBIDDEN', 'The endpoint rejected the saved token.');
        }
        if (response.status === 404) {
          throw new YokaiError('NOT_FOUND', 'The requested resource was not found or the token cannot access it.');
        }
        throw new YokaiError('INTERNAL', 'The credential endpoint could not complete the request.');
      }
      const result = await readResponse(response, token, format, accept, limit);
      signal.throwIfAborted();
      return result;
    } catch (error) {
      if (parent.aborted || controller.signal.aborted) throw new YokaiError('CANCELLED', 'Credential request cancelled.');
      if (deadline.aborted) throw new YokaiError('TIMEOUT', 'Credential request timed out.');
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('INTERNAL', 'Could not read the saved credential or contact its endpoint.');
    } finally {
      this.requests.delete(account);
    }
  }
}
