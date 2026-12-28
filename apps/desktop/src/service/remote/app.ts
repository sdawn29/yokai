/** The workbench as a paired device gets it: the app's files, its operations and its events. */
import { randomUUID } from 'node:crypto';
import { readdir, readFile, rename } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';
import { actionSchemas, problem, YokaiError } from '@yokai/workbench-contract';
import type { Actions } from '@yokai/workbench-contract';
import { csp, framePolicies, pageTypes } from '../../config/pages';
import { hostSchemas } from '../../shared/service-messages';
import { desktopHost, runWithHost, subscribe } from '../host';
import type { Host } from '../host';
import { receive } from '../receive';
import type { IpcHandlers } from '../receive';
import { agentChanged, terminalOutput, viewChanged, workbenchChanged } from '@yokai/workbench-contract/channels';

import { deviceEvent } from './device-view';

/** What a device may not ask: it would let the network let itself in, take a secret or act on the Mac's screen. */
const atTheMac = new Set<keyof Actions>(['enableGitLab', 'setRemoteAccess', 'startPairing', 'cancelPairing',
  'listMachines', 'pairMachine', 'setUpMachine', 'cancelMachineSetup', 'cancelMachinePairing', 'removeMachine', 'machineProject', 'cloneToMachine', 'moveThread', 'updateExtensionCredential', 'signInProvider', 'openInEditor', 'showFolder']);
/** Forgetting a token takes no secret and asks the device first, so it is not only for the Mac. */
const removesToken = (action: string, args: unknown) => action === 'updateExtensionCredential' && (args as { action?: unknown } | undefined)?.action === 'remove';
/** What a phone reads to add the workbench to its Home Screen. It reads them without its cookie, so anyone on the network may. */
export const installFiles = ['manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
/**
 * Added for a paired device only: the desktop window installs nothing. The icon is in the page itself,
 * since iOS fetches a linked one apart from Safari, where the certificate is not accepted, and draws a letter.
 */
const installTags = (icon: Buffer) => '<link rel="manifest" href="/manifest.webmanifest">'
  + `<link rel="apple-touch-icon" href="data:image/png;base64,${icon.toString('base64')}"><meta name="mobile-web-app-capable" content="yes">`;
const eventNames = [agentChanged, terminalOutput, viewChanged, workbenchChanged];
/** An attachment is the largest thing sent; `receive` holds each operation to its own budget. */
const bodyBytes = 13 * 1024 * 1024;
/** A device this far behind is cut off, and reads everything again when it comes back. */
const behindBytes = 32 * 1024 * 1024;
const beatMs = 15_000;
const folderLimit = 1000;

const call = z.strictObject({ action: z.string(), args: z.unknown().optional() });
const answered = z.strictObject({ id: z.uuid(), value: z.unknown().optional() });

interface Client {
  token: string;
  stream: ServerResponse;
  gone: AbortController;
  asks: Map<string, (value: unknown) => void>;
  host: Host;
}

export interface RemoteApp {
  /** A request from a paired device that pairing itself does not answer. */
  handle(request: IncomingMessage, response: ServerResponse, token: string): Promise<void>;
  /** Cuts off the devices that are no longer paired. */
  revoke(paired: (token: string) => boolean): void;
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) if ((size += chunk.length) <= bodyBytes) chunks.push(chunk);
  return size > bodyBytes ? undefined : JSON.parse(Buffer.concat(chunks).toString()) as unknown;
}

const write = (client: Client, value: unknown) => {
  if (client.stream.writableLength > behindBytes) client.stream.destroy();
  else client.stream.write(`data: ${JSON.stringify(value)}\n\n`);
};

function deviceHost(client: () => Client): Host {
  /** Asks the person at the device. Undefined when they leave without answering. */
  const ask = async (method: 'confirm' | 'chooseFolders' | 'chooseFile', args: unknown): Promise<unknown> => {
    const device = client();
    const id = randomUUID();
    const value = await new Promise<unknown>((resolve) => {
      if (device.gone.signal.aborted) return resolve(undefined);
      device.asks.set(id, resolve);
      write(device, { kind: 'ask', id, method, args });
    });
    device.asks.delete(id);
    const result = hostSchemas[method].result.safeParse(value);
    return result.success ? result.data : undefined;
  };
  const tell = async (method: 'copyText' | 'openLink', args: string) => write(client(), { kind: 'ask', id: randomUUID(), method, args });
  return {
    confirm: async (question) => await ask('confirm', question) === true,
    chooseFolders: async (options) => await ask('chooseFolders', options) as string[] | undefined,
    chooseFile: async (options) => await ask('chooseFile', options) as string | undefined,
    copyText: (text) => tell('copyText', text),
    openLink: (url) => tell('openLink', url),
    openFolder: async () => false,
    // Pages are drawn in the Mac's own window.
    browse: async () => ({ kind: 'failed', message: 'The browser works in Yokai’s own window only.' }),
    showInFolder: async () => {},
    // ponytail: a headless Mac moves it within the home volume only; a file elsewhere fails and stays.
    trash: (file) => desktopHost()?.trash(file) ?? rename(file, path.join(homedir(), '.Trash', `${randomUUID().slice(0, 8)}-${path.basename(file)}`)),
    notify: async (notice) => await desktopHost()?.notify(notice) ?? false,
    appIcon: async () => undefined,
  };
}

/** One level of the Mac's folders, for choosing one from a device. */
async function folder(asked: string | null, files: boolean) {
  const current = path.resolve(asked || homedir());
  const entries = (await readdir(current, { withFileTypes: true }).catch(() => {
    throw new YokaiError('NOT_FOUND', 'This folder cannot be read.');
  })).filter((entry) => !entry.name.startsWith('.') && (entry.isDirectory() || files && entry.isFile()))
    .map((entry) => ({ name: entry.name, folder: entry.isDirectory() }))
    .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name)).slice(0, folderLimit);
  return { path: current, parent: path.dirname(current), entries };
}

export function createRemoteApp({ directory, handlers }: {
  /** The built workbench. */
  directory: string;
  handlers: IpcHandlers;
}): RemoteApp {
  const clients = new Map<string, Client>();
  let files: Promise<Map<string, { body: Buffer; packed: Buffer; type: string }>> | undefined;

  subscribe((channel, payload) => {
    if (!clients.size || !eventNames.includes(channel as typeof agentChanged)) return;
    const shown = deviceEvent(channel, payload);
    for (const client of clients.values()) write(client, { kind: 'event', channel, payload: shown });
  });

  async function load() {
    const assets = await readdir(path.join(directory, 'assets'), { withFileTypes: true });
    const names = ['index.html', 'diagram.html', 'visual.html', 'app.html', ...installFiles, ...assets.filter((file) => file.isFile()).map((file) => `assets/${file.name}`)];
    const loaded = new Map<string, { body: Buffer; packed: Buffer; type: string }>();
    await Promise.all(names.map(async (name) => {
      const type = pageTypes[path.extname(name)];
      if (!type) return;
      let body = await readFile(path.join(directory, name));
      if (name === 'index.html') {
        const tags = installTags(await readFile(path.join(directory, 'apple-touch-icon.png')));
        body = Buffer.from(body.toString().replace('</head>', `${tags}</head>`));
      }
      loaded.set('/' + name, { body, packed: gzipSync(body), type });
    }));
    return loaded;
  }

  /** Read once. A failed read is not kept, since a build may be replacing the files just then. */
  function built() {
    return (files ??= load().catch((error: unknown) => { files = undefined; throw error; }));
  }

  function listen(response: ServerResponse, key: string, token: string) {
    clients.get(key)?.stream.destroy();
    const gone = new AbortController();
    const client: Client = { token, stream: response, gone, asks: new Map(), host: deviceHost(() => client) };
    clients.set(key, client);
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    response.write('retry: 2000\n\n');
    const beat = setInterval(() => response.write(':\n\n'), beatMs);
    response.on('close', () => {
      clearInterval(beat);
      gone.abort();
      for (const resolve of client.asks.values()) resolve(undefined);
      if (clients.get(key) === client) clients.delete(key);
    });
  }

  return {
    revoke(paired) {
      for (const client of clients.values()) if (!paired(client.token)) client.stream.destroy();
    },
    async handle(request, response, token) {
      const url = new URL(request.url ?? '/', 'https://yokai');
      const json = (value: unknown, status = 200) => response.writeHead(status, {
        'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
      }).end(JSON.stringify(value));
      const key = `${token} ${url.searchParams.get('client')}`;

      if (request.method === 'GET') {
        if (url.pathname === '/events') return listen(response, key, token);
        if (url.pathname === '/folders') {
          return void await folder(url.searchParams.get('path'), url.searchParams.has('files'))
            .then((value) => json({ ok: true, value }), (error: unknown) => json({ ok: false, error: problem(error, { code: 'INTERNAL', message: 'This folder cannot be read.' }) }));
        }
        const name = url.pathname === '/' ? '/index.html' : url.pathname;
        const file = (await built()).get(name);
        if (!file) return void response.writeHead(404).end();
        const packed = /\bgzip\b/.test(String(request.headers['accept-encoding']));
        return void response.writeHead(200, {
          'content-type': file.type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
          // The page asks the Mac for operations and events, which the desktop's page never does.
          'content-security-policy': framePolicies[name] ?? `${csp}; connect-src 'self'; manifest-src 'self'`,
          // An asset's name holds a hash of what is in it.
          'cache-control': name.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-store',
          ...(packed && { 'content-encoding': 'gzip' }),
        }).end(packed ? file.packed : file.body);
      }

      if (request.method !== 'POST' || url.pathname !== '/rpc' && url.pathname !== '/answer') return void response.writeHead(404).end();
      if (request.headers.origin?.toLowerCase() !== `https://${request.headers.host?.toLowerCase()}`
        || request.headers['content-type'] !== 'application/json') return void response.writeHead(403).end();
      const client = clients.get(key);
      // Its questions would have nowhere to go. The page waits for its stream and asks again.
      if (!client) return void response.writeHead(409).end();
      const body = await readBody(request);
      if (body === undefined) return void response.writeHead(413).end();
      // Removed, or its stream replaced, while the body was on its way. Asking again goes through pairing first.
      if (client.gone.signal.aborted) return void response.writeHead(409).end();

      if (url.pathname === '/answer') {
        const answer = answered.parse(body);
        client.asks.get(answer.id)?.(answer.value);
        return void json({ ok: true });
      }
      const { action, args } = call.parse(body);
      if (!Object.hasOwn(actionSchemas, action) || atTheMac.has(action as keyof Actions) && !removesToken(action, args)) {
        return void json({ ok: false, error: { code: 'FORBIDDEN', message: 'Do this on your Mac.' } });
      }
      json(await runWithHost({ host: client.host, signal: client.gone.signal },
        () => receive(handlers, action as keyof Actions, args)));
    },
  };
}
