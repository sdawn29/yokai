import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import https from 'node:https';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { agentChanged } from '@yokai/workbench-contract/channels';
import { publish, requireHost } from '../src/service/host';
import type { IpcHandlers } from '../src/service/receive';
import { RemoteAccess } from '../src/service/remote/access';
import net from 'node:net';
import { readLines, writeLine } from '../src/shared/control';
import { serveControl } from '../src/service/remote/control';
import { createRemoteApp, installFiles } from '../src/service/remote/app';

function request(url: string, options: https.RequestOptions = {}, body?: string) {
  return new Promise<{ status: number; body: string; headers: IncomingHttpHeaders }>((resolve, reject) => {
    const sent = https.request(url, { rejectUnauthorized: false, agent: false, ...options }, (answer) => {
      let text = '';
      answer.on('data', (chunk) => { text += chunk; });
      answer.on('end', () => resolve({ status: answer.statusCode!, body: text, headers: answer.headers }));
    });
    sent.on('error', reject);
    sent.end(body);
  });
}

type Message = { kind: string; id: string; method?: string };

/** An open event stream, read as it arrives. */
function stream(url: string, headers: Record<string, string>) {
  return new Promise<{ answer: IncomingMessage; next(): Promise<Message>; close(): void }>((resolve, reject) => {
    const sent = https.request(url, { rejectUnauthorized: false, agent: false, headers }, (answer) => {
      const messages: Message[] = [];
      let text = '';
      answer.on('error', () => {});
      answer.on('data', (chunk) => {
        text += chunk;
        for (let end = text.indexOf('\n\n'); end >= 0; end = text.indexOf('\n\n')) {
          const line = text.slice(0, end);
          text = text.slice(end + 2);
          if (line.startsWith('data: ')) messages.push(JSON.parse(line.slice(6)));
        }
      });
      resolve({
        answer, close: () => sent.destroy(),
        async next() {
          for (let tries = 0; tries < 200; tries++) { if (messages.length) return messages.shift()!; await delay(10); }
          throw new Error('Nothing arrived');
        },
      });
    });
    sent.on('error', reject);
    sent.end();
  });
}

test('only a paired device gets the app, its operations and its events', async (context) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'yokai-app-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const dist = path.join(dir, 'dist');
  await mkdir(path.join(dist, 'assets'), { recursive: true });
  for (const name of ['diagram.html', 'visual.html', 'app.html', 'assets/app.js', ...installFiles]) await writeFile(path.join(dist, name), name);
  await writeFile(path.join(dist, 'index.html'), '<head></head>');
  await writeFile(path.join(dir, 'secret.txt'), 'not served');

  const answers: unknown[] = [];
  // Stands in for the backend: an operation that asks the person, as trusting a folder does.
  const handlers = {
    getAppInfo: async () => {
      answers.push(await requireHost().host.confirm({ title: 'Sure?', body: 'Body', details: [], confirm: 'Yes' }));
      return null;
    },
    listTrustedFolders: async () => ['/folder'],
    startPairing: async () => { throw new Error('Must not be reached'); },
    updateExtensionCredential: async () => null,
  } as unknown as IpcHandlers;

  const remote = new RemoteAccess({ folder: path.join(dir, 'remote'), hostName: async () => 'localhost', port: 0, bind: '127.0.0.1' });
  remote.app = createRemoteApp({ directory: dist, handlers });
  context.after(() => remote.close());
  await remote.resume();
  await remote.setEnabled(true);
  const address = remote.status().address!;

  for (const [route, status] of [['/', 302], ['/assets/app.js', 404], ['/events?client=a', 401], ['/folders', 404]] as const) {
    assert.equal((await request(address + route)).status, status, route);
  }
  assert.equal((await request(address + '/rpc', { method: 'POST' }, '{}')).status, 401);
  // The files may be missing for a moment while a build replaces them. That is not remembered.
  await rm(path.join(dist, 'index.html'));
  await assert.rejects(request(`${address}/${installFiles[0]}`));
  await writeFile(path.join(dist, 'index.html'), '<head></head>');
  // A phone reads these without its cookie, and nothing else of the app.
  for (const name of installFiles) assert.equal((await request(`${address}/${name}`)).body, name);

  const code = (await remote.startPairing(async () => true)).url.split('#')[1]!;
  const claimed = await request(address + '/pair', { method: 'POST', headers: { origin: address, 'content-type': 'application/json' } }, JSON.stringify({ code, name: 'iPhone' }));
  const cookie = claimed.headers['set-cookie']![0]!.split(';')[0]!;
  await delay(10);

  const get = (route: string) => request(address + route, { headers: { cookie } });
  assert.match((await get('/')).body, /^<head><link rel="manifest" href="\/manifest.webmanifest"><link rel="apple-touch-icon" href="data:image\/png;base64,.*<\/head>$/);
  assert.match(String((await get('/')).headers['content-security-policy']), /connect-src 'self'/);
  assert.equal((await get('/assets/app.js')).body, 'assets/app.js');
  assert.equal((await get('/assets/..%2f..%2fsecret.txt')).status, 404);
  assert.equal((await get('/secret.txt')).status, 404);

  const post = (route: string, body: object, origin = address) => request(`${address}${route}?client=a`,
    { method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' } }, JSON.stringify(body));
  assert.equal((await post('/rpc', { action: 'listTrustedFolders' })).status, 409, 'no stream yet');

  const events = await stream(address + '/events?client=a', { cookie });
  const call = async (action: string) => JSON.parse((await post('/rpc', { action })).body);
  assert.deepEqual(await call('listTrustedFolders'), { ok: true, value: ['/folder'] });
  assert.equal((await post('/rpc', { action: 'listTrustedFolders' }, 'https://evil.example')).status, 403);
  for (const action of ['startPairing', 'setRemoteAccess', 'cancelPairing', 'openInEditor', 'showFolder', 'updateExtensionCredential', 'signInProvider', 'toString']) {
    assert.equal((await call(action)).error.code, 'FORBIDDEN', action);
  }

  // A token is typed only at the Mac, and can be forgotten from a device.
  const token = async (action: string) => JSON.parse((await post('/rpc', { action: 'updateExtensionCredential', args: { id: 'sample.tool', action } })).body);
  assert.equal((await token('set')).error.code, 'FORBIDDEN');
  assert.deepEqual(await token('remove'), { ok: true, value: null });

  publish.event(agentChanged, { revision: 1 });
  assert.deepEqual(await events.next(), { kind: 'event', channel: agentChanged, payload: { revision: 1 } });

  // A question goes to the device that asked, and its answer counts.
  const asked = call('getAppInfo');
  const question = await events.next();
  assert.equal(question.method, 'confirm');
  await post('/answer', { id: question.id, value: true });
  await asked;
  // Leaving without answering is a no.
  const left = post('/rpc', { action: 'getAppInfo' });
  await events.next();
  events.close();
  await left;
  assert.deepEqual(answers, [true, false]);

  // A device removed while its request is still arriving does not get it done.
  const cut = await stream(address + '/events?client=a', { cookie });
  const late = new Promise<number>((resolve, reject) => {
    const sent = https.request(`${address}/rpc?client=a`, { method: 'POST', rejectUnauthorized: false, agent: false,
      headers: { cookie, origin: address, 'content-type': 'application/json' } }, (answer) => { answer.resume(); resolve(answer.statusCode!); });
    sent.on('error', reject);
    sent.write('{"action":');
    setTimeout(() => { cut.close(); }, 50);
    setTimeout(() => { sent.end('"getAppInfo"}'); }, 150);
  });
  assert.equal(await late, 409);
  assert.equal(answers.length, 2, 'nothing ran');

  const again = await stream(address + '/events?client=a', { cookie });
  const ended = new Promise((resolve) => again.answer.on('close', resolve));
  remote.removeDevice(remote.status().devices[0]!.id);
  await ended;
  assert.equal((await get('/')).status, 302);
});

test('the yokai command learns where a token goes, then saves it', async (context) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'yk-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const saved: string[] = [];
  const socketPath = path.join(dir, 'c', 's');
  const close = await serveControl(socketPath, {} as RemoteAccess,
    (id) => ({ endpoint: `https://${id}.example/api`, save: async (token) => { saved.push(token); } }));
  context.after(close);

  async function say(token: string) {
    const socket = net.connect(socketPath);
    const replies: unknown[] = [];
    let heard = () => {};
    readLines(socket, (value) => { replies.push(value); heard(); });
    const next = async () => { while (!replies.length) await new Promise<void>((resolve) => { heard = resolve; }); return replies.shift(); };
    writeLine(socket, { op: 'token', id: 'sample' });
    assert.deepEqual(await next(), { endpoint: 'https://sample.example/api' });
    writeLine(socket, { token });
    const reply = await next();
    socket.end();
    return reply;
  }

  assert.deepEqual(await say(''), { saved: false });
  assert.deepEqual(await say('secret-token'), { saved: true });
  assert.deepEqual(saved, ['secret-token']);
});
