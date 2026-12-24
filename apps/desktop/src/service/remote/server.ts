/** The only thing Yokai puts on the network. No workbench operation is reachable through it. */
import https from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BlockList, isIPv4, isIPv6 } from 'node:net';
import type { Socket } from 'node:net';
import { z } from 'zod';
import { page, pagePolicy } from './page';
import type { Pairing } from './pairing';
import { installFiles } from './app';
import type { RemoteApp } from './app';

const local = new BlockList();
for (const [net, prefix] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16]] as const) {
  local.addSubnet(net, prefix, 'ipv4');
}
local.addAddress('::1', 'ipv6');
local.addSubnet('fc00::', 7, 'ipv6');
local.addSubnet('fe80::', 10, 'ipv6');

/** Whether a connection comes from this network. A forwarded router port brings a public address and is refused. */
export function isPrivateAddress(address: string | undefined) {
  if (!address) return false;
  const bare = address.replace(/^::ffff:(?=\d+\.)/i, '').split('%')[0]!;
  if (isIPv4(bare)) return local.check(bare, 'ipv4');
  return isIPv6(bare) && local.check(bare, 'ipv6');
}

const installRoutes = new Set(installFiles.map((name) => `GET /${name}`));
const bodyBytes = 4096;
const cookieName = '__Host-yokai';
/** The most a browser keeps a cookie. */
const cookieSeconds = 400 * 24 * 60 * 60;
/** Wrong codes allowed in a minute. A code cannot be guessed; this only keeps a flood cheap. */
const failuresPerMinute = 10;
const claim = z.strictObject({ code: z.string().max(100), name: z.string().max(200) });

export function createRemoteServer({ tls, names, hostName, pairing, app }: {
  tls: { key: string; cert: string };
  /** The `Host` values that are this server's, which stops a page elsewhere from reaching it by another name. */
  names: () => string[];
  hostName: string;
  pairing: Pairing;
  app?: RemoteApp;
}) {
  let failures = 0;
  let failuresSince = 0;

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const send = (status: number, body = '', headers: Record<string, string> = {}) => {
      response.writeHead(status, {
        'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...headers,
      }).end(body);
    };
    const json = (value: object, headers: Record<string, string> = {}) =>
      send(200, JSON.stringify(value), { 'content-type': 'application/json', ...headers });
    const host = request.headers.host?.toLowerCase() ?? '';
    if (!names().includes(host)) return send(421);
    const route = `${request.method} ${request.url?.split('?')[0]}`;
    const token = new RegExp(`(?:^|;\\s*)${cookieName}=([\\w-]{1,100})`).exec(request.headers.cookie ?? '')?.[1];

    if (route === 'GET /pair') return send(200, page, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': pagePolicy });
    if (route === 'GET /me') {
      const state = token ? pairing.state(token) : undefined;
      return state ? json({ ...state, host: hostName }) : send(401);
    }
    if (app && request.method === 'GET' && installRoutes.has(route)) return app.handle(request, response, '');
    if (route !== 'POST /pair') {
      if (!app) return send(404);
      if (token && pairing.state(token)?.state === 'paired') return app.handle(request, response, token);
      if (route === 'GET /') return send(302, '', { location: '/pair' });
      return send(route === 'POST /rpc' || route === 'GET /events' ? 401 : 404);
    }

    if (request.headers.origin?.toLowerCase() !== `https://${host}` || request.headers['content-type'] !== 'application/json') return send(403);
    const chunks: Buffer[] = [];
    let size = 0;
    // Read to its end even when too long, so that the answer arrives.
    for await (const chunk of request as AsyncIterable<Buffer>) if ((size += chunk.length) <= bodyBytes) chunks.push(chunk);
    if (size > bodyBytes) return send(413);
    if (Date.now() - failuresSince > 60_000) { failures = 0; failuresSince = Date.now(); }
    if (failures >= failuresPerMinute) return send(429);
    let body: z.infer<typeof claim>;
    try { body = claim.parse(JSON.parse(Buffer.concat(chunks).toString())); } catch { return send(400); }
    const claimed = pairing.claim(body.code, body.name);
    if (!claimed) { failures++; return send(403); }
    return json({ state: 'waiting' }, {
      'set-cookie': `${cookieName}=${claimed.token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${cookieSeconds}`,
    });
  }

  const server = https.createServer({ ...tls, requestTimeout: 10_000, headersTimeout: 5_000 }, (request, response) => {
    // Never the request: its headers hold the token.
    void answer(request, response).catch(() => response.destroy());
  });
  // Before the handshake, so that an address from elsewhere learns nothing, not even the certificate.
  server.prependListener('connection', (socket: Socket) => { if (!isPrivateAddress(socket.remoteAddress)) socket.destroy(); });
  return server;
}
