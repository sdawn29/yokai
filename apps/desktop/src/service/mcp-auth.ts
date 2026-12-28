import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import type { OAuthClientInformationMixed } from '@modelcontextprotocol/sdk/shared/auth.js';
import { OAuthClientInformationFullSchema, OAuthClientInformationSchema, OAuthTokensSchema } from '@modelcontextprotocol/sdk/shared/auth.js';
import type { McpOAuthClient, McpRecord } from '@yokai/workbench-contract';
import { macKeychain } from '../extension/keychain';
import { launch } from './launch';
import type { Host } from './host';

// A changed endpoint or command must never inherit the former destination's credentials.
export function account({ id, name, project, transport }: McpRecord) {
  return createHash('sha256').update(JSON.stringify([id, name, project, transport])).digest('hex');
}

export const vault = () => macKeychain(createHash('sha256').update(launch().profile).digest('hex'), 'MCP');

export function oauth(id: string, signal: AbortSignal, interactive?: { redirect: string; state: string; host: Host }, store = vault(), registered?: McpOAuthClient): OAuthClientProvider {
  let verifier = '';
  let read: string | null = null;
  return {
    // The SDK only refreshes tokens for a provider with a redirect. A session's is never opened: signing in needs `login`.
    redirectUrl: interactive?.redirect ?? 'http://127.0.0.1/callback',
    clientMetadata: {
      client_name: 'Yokai', redirect_uris: interactive ? [interactive.redirect] : [],
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none',
    },
    state: () => interactive?.state ?? randomUUID(),
    async clientInformation() {
      if (registered) {
        const secret = registered.clientSecret && await store.read(id + ':var:' + registered.clientSecret.slice(2, -1), signal);
        if (registered.clientSecret && !secret) throw new Error('Client secret required');
        return { issuer: registered.issuer, client_id: registered.clientId, ...(secret && { client_secret: secret }) };
      }
      const data = await store.read(id + ':client', signal);
      if (!data) return undefined;
      const value = JSON.parse(data);
      return OAuthClientInformationFullSchema.safeParse(value).data ?? OAuthClientInformationSchema.parse(value);
    },
    async tokens() {
      const data = read = await store.read(id + ':tokens', signal);
      return data ? OAuthTokensSchema.parse(JSON.parse(data)) : undefined;
    },
    // Left out of a session, so that it can never register a client of its own.
    ...(interactive && {
      async saveClientInformation(value: OAuthClientInformationMixed) { signal.throwIfAborted(); await store.save(id + ':client', JSON.stringify(value)); },
    }),
    async saveTokens(value) { signal.throwIfAborted(); await store.save(id + ':tokens', JSON.stringify(value)); },
    async redirectToAuthorization(url) {
      if (!interactive || url.protocol !== 'https:' || url.username || url.password) throw new Error('Sign in required');
      await interactive.host.openLink(url.href);
    },
    saveCodeVerifier(value) { verifier = value; },
    codeVerifier() { return verifier; },
    async invalidateCredentials(scope) {
      // Another session may have refreshed first, which makes the token this one sent invalid but not the saved one.
      if (scope === 'tokens' && read !== null && await store.read(id + ':tokens', signal) !== read) return;
      if (scope === 'all' || scope === 'client') await store.remove(id + ':client');
      if (scope === 'all' || scope === 'tokens') await store.remove(id + ':tokens');
    },
  };
}

export async function login(id: string, serverUrl: string, host: Host, parent: AbortSignal, registered?: McpOAuthClient) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(120_000)]);
  const state = randomUUID();
  const server = createServer();
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening', { signal });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error();
    const authority = '127.0.0.1:' + address.port;
    const redirect = 'http://' + authority + '/callback';
    const provider = oauth(id, signal, { redirect, state, host }, vault(), registered);
    const code = new Promise<string>((resolve) => {
      server.on('request', (request, response) => {
        const url = new URL(redirect);
        url.search = request.url?.split('?')[1] ?? '';
        const value = url.searchParams.get('code');
        if (request.method !== 'GET' || request.headers.host !== authority || !request.url?.startsWith('/callback?') ||
          url.searchParams.get('state') !== state || !value) {
          response.writeHead(400).end();
          return;
        }
        response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('Return to Yokai.');
        resolve(value);
      });
    });
    const options = { serverUrl, fetchFn: guardedFetch(serverUrl, signal) };
    if (await auth(provider, options) === 'REDIRECT') {
      signal.throwIfAborted();
      const authorizationCode = await Promise.race([code, once(signal, 'abort').then(() => { throw new Error(); })]);
      if (await auth(provider, { ...options, authorizationCode }) !== 'AUTHORIZED') throw new Error();
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

export function guardedFetch(endpoint: string, signal: AbortSignal): typeof fetch {
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.protocol !== 'https:' && url.origin !== new URL(endpoint).origin) throw new Error('Unsupported destination');
    return fetch(input, { ...init, redirect: 'error', signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal });
  };
}
