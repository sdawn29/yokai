import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { RemoteAccess } from '../src/service/remote/access';
import { parseLink } from '../src/service/remote/machine-client';
import { Machines } from '../src/service/remote/machines';

/** The other Mac, a place for this one's machines, and tokens kept in memory rather than the Keychain. */
async function setup(context: TestContext) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-machines-'));
  const other = new RemoteAccess({ folder: path.join(folder, 'other'), hostName: async () => 'localhost', port: 0, bind: '127.0.0.1' });
  await other.setEnabled(true);
  context.after(async () => { await other.close(); await rm(folder, { recursive: true, force: true }); });
  const kept = new Map<string, string>();
  const file = path.join(folder, 'machines.json');
  const machines = new Machines(file, {
    read: async (id) => kept.get(id) ?? null,
    save: async (id, token) => { kept.set(id, token); },
    remove: async (id) => { kept.delete(id); },
  }, 20);
  context.after(() => machines.cancel());
  return { other, machines, kept, file };
}

async function settled(machines: Machines) {
  for (let attempt = 0; attempt < 250; attempt++) {
    const status = await machines.status();
    if (!status.pairing || status.pairing.error) return status;
    await delay(20);
  }
  assert.fail('Pairing did not finish');
}

test('a link must name a certificate', () => {
  assert.throws(() => parseLink('https://mac.local:47821/pair#abcdefghij'), /that yokai pair prints/);
  assert.throws(() => parseLink(`http://mac.local:47821/pair#code=abcdefghij&cert=${'A'.repeat(64)}`));
  assert.equal(parseLink(`https://mac.local:47821/pair#code=abcdefghij&cert=${'a'.repeat(64)}`).fingerprint, 'A'.repeat(64));
});

test('a Mac is paired once it allows this one, and shows what became of it', async (context) => {
  const { other, machines, kept, file } = await setup(context);
  let allow!: (value: boolean) => void;
  const { machineLink } = await other.startPairing(() => new Promise((resolve) => { allow = resolve; }));

  const waiting = await machines.pair(machineLink, ' mac-mini ');
  assert.deepEqual([waiting.machines, waiting.pairing?.name], [[], 'mac-mini']);
  allow(true);
  const paired = await settled(machines);
  assert.deepEqual(paired.machines.map(({ name, state }) => [name, state]), [['mac-mini', 'connected']]);
  assert.equal(other.status().devices.length, 1);
  const [token] = [...kept.values()];
  assert.ok(token && !(await readFile(file, 'utf8')).includes(token), 'the token is not in the file');

  other.removeDevice(other.status().devices[0]!.id);
  assert.equal((await machines.status()).machines[0]!.state, 'removed');
  await other.close();
  assert.equal((await machines.status()).machines[0]!.state, 'offline');
  await machines.remove(paired.machines[0]!.id);
  assert.equal(kept.size, 0);
});

test('a refusal keeps nothing', async (context) => {
  const { other, machines, kept } = await setup(context);
  const { machineLink } = await other.startPairing(async () => false);
  await machines.pair(machineLink);
  const status = await settled(machines);
  assert.match(status.pairing!.error!, /did not allow/);
  assert.deepEqual([status.machines, kept.size], [[], 0]);
});

test('nothing is sent to a certificate the link does not name', async (context) => {
  const { other, machines } = await setup(context);
  let asked = 0;
  const { machineLink } = await other.startPairing(async () => { asked++; return true; });
  await assert.rejects(machines.pair(machineLink.replace(/cert=.*/, `cert=${'0'.repeat(64)}`)), /different certificate/);
  assert.equal(asked, 0);
  // The code was never spent.
  await machines.pair(machineLink);
  await settled(machines);
  assert.equal(asked, 1);
});
