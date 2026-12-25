import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import https from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
import { lockProfile } from '../src/service/profile-lock';
import { RemoteAccess, reachableHost } from '../src/service/remote/access';
import { ensureCertificate } from '../src/service/remote/certificate';
import { DeviceStore } from '../src/service/remote/devices';
import { Pairing } from '../src/service/remote/pairing';
import { isPrivateAddress } from '../src/service/remote/server';
import { controlSocket } from '../src/shared/profile';

async function folder(context: TestContext) {
  const made = await mkdtemp(path.join(tmpdir(), 'yokai-remote-'));
  context.after(() => rm(made, { recursive: true, force: true }));
  return made;
}

test('the certificate is made once for a name, and only its owner can read it', async (context) => {
  const dir = await folder(context);
  const first = await ensureCertificate(dir, 'mac.local');
  assert.match(first.cert, /BEGIN CERTIFICATE/);
  assert.equal((await stat(path.join(dir, 'key.pem'))).mode & 0o077, 0);
  assert.equal((await ensureCertificate(dir, 'mac.local')).cert, first.cert);
  assert.notEqual((await ensureCertificate(dir, 'other.local')).cert, first.cert);
});

test('a Mac whose .local name does not resolve is reached by its address', async () => {
  const card = (address: string, internal = false) => ({ address, internal, family: 'IPv4' as const, netmask: '', mac: '', cidr: null });
  const interfaces = { lo0: [card('127.0.0.1', true)], utun3: [card('10.9.9.9')], en5: [card('169.254.3.3')], en0: [card('192.168.1.5')] };
  assert.equal(await reachableHost('mac.local', async () => {}, interfaces), 'mac.local');
  const unknown = async () => { throw new Error('ENOTFOUND'); };
  assert.equal(await reachableHost('mac.local', unknown, interfaces), '192.168.1.5');
  assert.equal(await reachableHost('mac.local', unknown, { lo0: interfaces.lo0 }), 'mac.local');
});

test('a code works once, and a device gets nothing until it is approved', async (context) => {
  const dir = await folder(context);
  const devices = new DeviceStore(path.join(dir, 'devices.json'));
  let now = 0;
  const pairing = new Pairing(devices, () => now);
  let answer!: (allow: boolean) => void;
  const asked: string[] = [];
  const approve = (name: string) => { asked.push(name); return new Promise<boolean>((resolve) => { answer = resolve; }); };

  const { code } = pairing.start(approve);
  assert.equal(pairing.claim('wrong', 'Phone'), undefined);
  const claimed = pairing.claim(code, '  My\u001b[31m\nPhone  ')!;
  assert.equal(pairing.claim(code, 'Second'), undefined, 'the code is spent');
  assert.deepEqual(asked, ['My[31mPhone']);
  assert.deepEqual(pairing.state(claimed.token), { state: 'waiting' });
  assert.deepEqual(devices.list(), []);
  answer(true);
  await setImmediate();
  assert.deepEqual(pairing.state(claimed.token), { state: 'paired', name: 'My[31mPhone' });
  assert.doesNotMatch(await readFile(path.join(dir, 'devices.json'), 'utf8'), new RegExp(claimed.token));

  const again = new DeviceStore(path.join(dir, 'devices.json'));
  again.load();
  assert.equal(again.find(claimed.token)?.name, 'My[31mPhone');
  again.remove(again.list()[0]!.id);
  assert.equal(again.find(claimed.token), undefined);

  const refused = pairing.claim(pairing.start(approve).code, 'Refused')!;
  answer(false);
  await setImmediate();
  assert.equal(pairing.state(refused.token), undefined);

  const expired = pairing.start(approve);
  now += 5 * 60_000 + 1;
  assert.equal(pairing.claim(expired.code, 'Late'), undefined);
  const cancelled = pairing.start(approve);
  pairing.cancel();
  assert.equal(pairing.claim(cancelled.code, 'Late'), undefined);
});

test('only addresses on this network are answered', () => {
  for (const address of ['127.0.0.1', '::1', '10.1.2.3', '172.20.0.5', '192.168.1.9', '169.254.3.3', '::ffff:192.168.1.9', 'fe80::1', 'fd00::2']) {
    assert.ok(isPrivateAddress(address), address);
  }
  for (const address of ['8.8.8.8', '172.32.0.1', '::ffff:1.1.1.1', '2001:db8::1', '', undefined]) assert.ok(!isPrivateAddress(address), String(address));
});

function request(url: string, options: https.RequestOptions = {}, body?: string) {
  return new Promise<{ status: number; body: string; headers: import('node:http').IncomingHttpHeaders }>((resolve, reject) => {
    const sent = https.request(url, { rejectUnauthorized: false, agent: false, ...options }, (answer) => {
      let text = '';
      answer.on('data', (chunk) => { text += chunk; });
      answer.on('end', () => resolve({ status: answer.statusCode!, body: text, headers: answer.headers }));
    });
    sent.on('error', reject);
    sent.end(body);
  });
}

test('remote access listens only while it is on, and pairs a phone', async (context) => {
  const dir = await folder(context);
  const make = () => new RemoteAccess({ folder: dir, hostName: async () => 'localhost', port: 0, bind: '127.0.0.1' });
  const remote = make();
  context.after(() => remote.close());
  await remote.resume();
  assert.deepEqual(remote.status(), { enabled: false, devices: [] });
  await assert.rejects(remote.startPairing(async () => true), { code: 'INVALID_REQUEST' });

  await remote.setEnabled(true);
  const { address } = remote.status();
  assert.match(address!, /^https:\/\/localhost:\d+$/);
  const { url, rows } = await remote.startPairing(async () => true);
  assert.equal(rows.length, rows[0]!.length);
  const code = url.split('#')[1]!;

  const page = await request(address + '/pair');
  assert.equal(page.status, 200);
  assert.match(String(page.headers['content-security-policy']), /default-src 'none'/);
  assert.equal((await request(address + '/me')).status, 401);
  assert.equal((await request(address + '/pair', { headers: { host: 'evil.example' } })).status, 421);
  assert.equal((await request(address + '/workbench')).status, 404);

  const post = (origin: string, body: string) => request(address + '/pair', { method: 'POST', headers: { origin, 'content-type': 'application/json' } }, body);
  const good = JSON.stringify({ code, name: 'iPhone' });
  assert.equal((await post('https://evil.example', good)).status, 403);
  assert.equal((await post(address!, 'x'.repeat(5000))).status, 413);
  const claimed = await post(address!, good);
  assert.equal(claimed.status, 200);
  const cookie = claimed.headers['set-cookie']![0]!;
  assert.match(cookie, /^__Host-yokai=[\w-]+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=\d+$/);
  const headers = { cookie: cookie.split(';')[0]! };
  await setImmediate();
  const me = await request(address + '/me', { headers });
  assert.equal(JSON.parse(me.body).state, 'paired');
  assert.equal(remote.status().devices[0]!.name, 'iPhone');

  // The setting and the device survive a restart.
  await remote.close();
  const restarted = make();
  context.after(() => restarted.close());
  await restarted.resume();
  assert.equal((await request(restarted.status().address + '/me', { headers })).status, 200);
  restarted.removeDevice(restarted.status().devices[0]!.id);
  assert.equal((await request(restarted.status().address + '/me', { headers })).status, 401);
  const last = restarted.status().address!;
  await restarted.setEnabled(false);
  await assert.rejects(request(last + '/me'), { code: 'ECONNREFUSED' });
});

test('a new code follows the Mac to its new address', async (context) => {
  let host = '192.168.1.5';
  const remote = new RemoteAccess({ folder: await folder(context), hostName: async () => host, port: 0, bind: '127.0.0.1' });
  context.after(() => remote.close());
  await remote.setEnabled(true);
  assert.match((await remote.startPairing(async () => true)).url, /^https:\/\/192\.168\.1\.5:/);
  host = '10.0.0.7';
  assert.match((await remote.startPairing(async () => true)).url, /^https:\/\/10\.0\.0\.7:/);
  assert.match(remote.status().address!, /10\.0\.0\.7/);
});

test('the headless service pairs a phone from the terminal, with no Electron app', { timeout: 60_000 }, async (context) => {
  const home = await folder(context);
  const profile = path.join(home, 'p');
  const env = { HOME: home, PATH: '/usr/bin:/bin', YOKAI_PROFILE: profile, YOKAI_REMOTE_PORT: '0', YOKAI_REMOTE_BIND: '127.0.0.1' };
  const compiled = path.join(__dirname, '../src');
  const run = (script: string, ...args: string[]) => {
    const child = spawn(process.execPath, [path.join(compiled, script), ...args], { env });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    context.after(() => { child.kill('SIGKILL'); });
    const exited = once(child, 'exit');
    const printed = async (pattern: RegExp) => {
      for (;;) {
        const found = pattern.exec(output);
        if (found) return found;
        if (child.exitCode !== null) assert.fail(`Ended without ${pattern}: ${output}`);
        await delay(25);
      }
    };
    return { child, exited, printed, output: () => output };
  };

  const absent = run('cli/yokai.js', 'status');
  await absent.exited;
  assert.match(absent.output(), /isn’t running in the background/);

  const service = run('service/headless.js');
  while (!existsSync(controlSocket(profile))) {
    assert.equal(service.child.exitCode, null, service.output());
    await delay(50);
  }
  assert.equal((await stat(path.dirname(controlSocket(profile)))).mode & 0o077, 0);
  assert.equal(lockProfile(profile, 100), undefined, 'the desktop app finds Yokai already running');

  const pair = run('cli/yokai.js', 'pair');
  await pair.printed(/Turn on remote access/);
  pair.child.stdin.write('y\n');
  const [, port, code] = await pair.printed(/https:\/\/[\w.-]+:(\d+)\/pair#([\w-]+)/);
  const address = `https://127.0.0.1:${port}`;
  const claimed = await request(address + '/pair', { method: 'POST', headers: { origin: address, 'content-type': 'application/json' } },
    JSON.stringify({ code, name: 'iPhone, Safari' }));
  assert.equal(claimed.status, 200, claimed.body);
  await pair.printed(/"iPhone, Safari" wants to pair/);
  pair.child.stdin.write('y\n');
  await pair.exited;
  assert.match(pair.output(), /Paired\./);
  const headers = { cookie: claimed.headers['set-cookie']![0]!.split(';')[0]! };
  assert.equal((await request(address + '/me', { headers })).status, 200);

  const removed = run('cli/yokai.js', 'devices', 'remove', '1');
  await removed.exited;
  assert.match(removed.output(), /Removed iPhone, Safari/);
  assert.equal((await request(address + '/me', { headers })).status, 401);

  // As a Mac setting this one up over SSH asks: one line of JSON at each turn.
  const setup = run('cli/yokai.js', 'pair', '--json');
  const [, link] = await setup.printed(/\{"link":"([^"]+)"\}/);
  const offered = new URLSearchParams(new URL(link!).hash.slice(1)).get('code');
  const mac = await request(address + '/pair', { method: 'POST', headers: { origin: address, 'content-type': 'application/json' } },
    JSON.stringify({ code: offered, name: 'MacBook, Yokai' }));
  assert.equal(mac.status, 200, mac.body);
  await setup.printed(/\{"ask":"MacBook, Yokai"\}/);
  setup.child.stdin.write('allow\n');
  await setup.exited;
  assert.match(setup.output(), /\{"paired":true\}/);

  service.child.kill('SIGTERM');
  await service.exited;
  assert.equal(service.child.exitCode, 0, service.output());
  assert.ok(!existsSync(controlSocket(profile)));
  const logged = await readFile(path.join(profile, 'logs', 'main.log'), 'utf8');
  for (const secret of [code!, headers.cookie.split('=')[1]!]) assert.ok(!(logged + service.output()).includes(secret));
});
