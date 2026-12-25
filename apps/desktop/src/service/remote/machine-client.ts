/** Reaching Yokai on another Mac. Nothing is sent until its certificate is the pinned one. */
import { request } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { connect } from 'node:tls';
import type { TLSSocket } from 'node:tls';
import { YokaiError } from '@yokai/workbench-contract';
import { isPrivateAddress } from './server';

const timeoutMs = 5_000;
const answerBytes = 4096;

export interface Peer {
  host: string;
  port: number;
  /** SHA-256 of the certificate, as 64 capital hex digits. */
  fingerprint: string;
}

export class CertificateMismatch extends Error {}

export function parseLink(link: string): Peer & { code: string } {
  const url = URL.canParse(link.trim()) ? new URL(link.trim()) : undefined;
  const values = new URLSearchParams(url?.hash.slice(1));
  const code = values.get('code') ?? '';
  const fingerprint = (values.get('cert') ?? '').toUpperCase();
  if (url?.protocol !== 'https:' || url.pathname !== '/pair' || url.username || url.password
    || !/^[\w-]{10,100}$/.test(code) || !/^[0-9A-F]{64}$/.test(fingerprint)) {
    throw new YokaiError('INVALID_INPUT', 'Paste the link for another Mac that pnpm yokai pair prints.');
  }
  return { host: url.hostname, port: Number(url.port || 443), fingerprint, code };
}

function pinned({ host, port, fingerprint }: Peer, signal: AbortSignal): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    // The certificate is self-signed, so it is checked against the pin here and not against an authority.
    const socket = connect({ host, port, rejectUnauthorized: false, ...(!isIP(host) && { servername: host }) });
    const fail = (error: Error) => { socket.destroy(); reject(error); };
    const abort = () => fail(new Error('Timed out'));
    signal.addEventListener('abort', abort, { once: true });
    socket.once('error', fail);
    socket.once('secureConnect', () => {
      signal.removeEventListener('abort', abort);
      if (!isPrivateAddress(socket.remoteAddress)) return fail(new Error('Not on a private network'));
      if (socket.getPeerCertificate().fingerprint256?.replaceAll(':', '') !== fingerprint) return fail(new CertificateMismatch());
      resolve(socket);
    });
  });
}

type Sent = { token?: string; body?: object; signal?: AbortSignal };

/** Sends one request over one checked connection and gives the answer as it arrives. Redirects are not followed. */
export async function open(peer: Peer, path: string, { token, body, signal }: Sent = {}): Promise<IncomingMessage> {
  signal?.throwIfAborted();
  const socket = await pinned(peer, AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]));
  const host = `${peer.host}:${peer.port}`;
  const sent = body && JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const outgoing = request({
      createConnection: () => socket, method: sent ? 'POST' : 'GET', path, signal,
      headers: {
        host, connection: 'close',
        ...(sent && { origin: `https://${host}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(sent) }),
        ...(token && { cookie: `__Host-yokai=${token}` }),
      },
    }, resolve);
    outgoing.on('error', reject);
    outgoing.on('close', () => socket.destroy());
    outgoing.end(sent);
  });
}

export async function readText(response: IncomingMessage, limit: number) {
  let text = '';
  response.setEncoding('utf8');
  for await (const chunk of response as AsyncIterable<string>) if ((text += chunk).length > limit) throw new Error('The answer is too long');
  return text;
}

/** One request and its whole answer. */
export async function ask(peer: Peer, path: string, { signal, limit = answerBytes, waitMs = timeoutMs, ...sent }: Sent & { limit?: number; waitMs?: number } = {}) {
  const response = await open(peer, path, { ...sent, signal: AbortSignal.any([AbortSignal.timeout(waitMs), ...(signal ? [signal] : [])]) });
  return { status: response.statusCode ?? 0, headers: response.headers, body: await readText(response, limit) };
}
