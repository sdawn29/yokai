import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { turnImageBytes, YokaiError } from '@yokai/workbench-contract';
import { imageType } from './activity-file';

const timeoutMs = 15_000;
const redirects = 3;
const local = new BlockList();
for (const [address, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) local.addSubnet(address, prefix);
for (const [address, prefix] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) local.addSubnet(address, prefix, 'ipv6');

type Resolve = (host: string) => Promise<readonly { address: string; family: number }[]>;

/** Only an https address on the public internet, so a reply cannot make Yokai call something on this machine or network. */
async function checked(address: string, resolve: Resolve) {
  const url = URL.parse(address);
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new YokaiError('FORBIDDEN', 'Pictures load from https addresses only.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const found = isIP(host) ? [{ address: host, family: isIP(host) }]
    : await resolve(host).catch(() => { throw new YokaiError('NOT_FOUND', 'This address could not be found.'); });
  if (!found.length || found.some((entry) => local.check(entry.address, entry.family === 6 ? 'ipv6' : 'ipv4'))) {
    throw new YokaiError('FORBIDDEN', 'Pictures are not loaded from this computer or its network.');
  }
  return url;
}

/** A picture from the web as a `data:` URL. No cookies or credentials go with the request. */
export async function fetchWebImage(address: string, signal: AbortSignal,
  request: typeof fetch = fetch, resolve: Resolve = (host) => lookup(host, { all: true })) {
  const both = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  let url = await checked(address, resolve);
  for (let hop = 0; hop <= redirects; hop++) {
    const response = await request(url, { signal: both, redirect: 'manual', credentials: 'omit' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = await checked(new URL(location, url).href, resolve);
      continue;
    }
    if (!response.ok || !response.body) throw new YokaiError('NOT_FOUND', `The server answered ${response.status}.`);
    const chunks: Uint8Array[] = [];
    let length = 0;
    // Node's stream can be walked, which the DOM's type for it does not say.
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      length += chunk.length;
      if (length > turnImageBytes) throw new YokaiError('INVALID_INPUT', 'Pictures over 8 MiB are not shown.');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    const type = imageType(bytes);
    if (!type) throw new YokaiError('INVALID_OUTPUT', 'This address is not a picture Yokai can show.');
    return { dataUrl: `data:${type};base64,${bytes.toString('base64')}` };
  }
  throw new YokaiError('INVALID_OUTPUT', 'This address redirects too many times.');
}
