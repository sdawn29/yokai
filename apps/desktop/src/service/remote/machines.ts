/** The Macs this one is paired with. Their tokens are in the credential store, never in the file. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { YokaiError } from '@yokai/workbench-contract';
import type { Machine, MachinesStatus } from '@yokai/workbench-contract';
import type { CredentialStore } from '../../extension/credential-broker';
import { ask, CertificateMismatch, parseLink } from './machine-client';
import type { Peer } from './machine-client';

const maxMachines = 20;
/** As long as the other Mac waits for its answer. */
const approvalMs = 2 * 60_000;
const storeMs = 3_500;

const saved = z.array(z.strictObject({
  id: z.uuid(), name: z.string().min(1).max(40), host: z.string(), port: z.number().int(), fingerprint: z.string(),
})).max(maxMachines);
const me = z.object({ state: z.enum(['waiting', 'paired']), host: z.string() });

/** A name from the network or the person is shown as text only. */
const clean = (name: string) => name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 40).trim();
const address = ({ host, port }: Peer) => `${host}:${port}`;

export class Machines {
  #machines: z.infer<typeof saved> = [];
  #pairing?: { name: string; address: string; error?: string; stop: AbortController };
  /** Told when a machine is paired or removed. */
  changed: () => void = () => {};

  constructor(private readonly file: string, private readonly tokens: CredentialStore, private readonly pollMs = 1_000) {
    try {
      this.#machines = saved.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The paired machines could not be read');
    }
  }

  async #save() {
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    await writeFile(this.file + '.next', JSON.stringify(this.#machines), { mode: 0o600 });
    await rename(this.file + '.next', this.file);
  }

  list() {
    return this.#machines;
  }

  token(id: string) {
    return this.tokens.read(id, AbortSignal.timeout(storeMs)).catch(() => null);
  }

  async #state(machine: z.infer<typeof saved>[number]): Promise<Machine['state']> {
    try {
      const token = await this.tokens.read(machine.id, AbortSignal.timeout(storeMs));
      if (!token) return 'removed';
      const answer = await ask(machine, '/me', { token });
      return answer.status === 401 ? 'removed' : answer.status === 200 ? 'connected' : 'offline';
    } catch (error) {
      return error instanceof CertificateMismatch ? 'changed' : 'offline';
    }
  }

  async status(): Promise<MachinesStatus> {
    const machines = await Promise.all(this.#machines.map(async (machine) =>
      ({ id: machine.id, name: machine.name, address: address(machine), state: await this.#state(machine) })));
    const pairing = this.#pairing;
    return { machines, ...(pairing && { pairing: { name: pairing.name, address: pairing.address, ...(pairing.error && { error: pairing.error }) } }) };
  }

  /** Spends the link's code, then waits in the background for the person at the other Mac. */
  async pair(link: string, name?: string) {
    this.cancel();
    const { code, ...peer } = parseLink(link);
    if (this.#machines.length >= maxMachines) throw new YokaiError('INVALID_REQUEST', 'Remove a machine before pairing another.');
    const stop = new AbortController();
    let token: string | undefined;
    let theirName = peer.host;
    try {
      const own = clean(`${hostname().replace(/\.local$/, '').slice(0, 33)}, Yokai`);
      const claim = await ask(peer, '/pair', { body: { code, name: own } });
      if (claim.status === 403) throw new YokaiError('INVALID_INPUT', 'This link no longer works. Run pnpm yokai pair again.');
      token = /__Host-yokai=([\w-]+)/.exec(claim.headers['set-cookie']?.join() ?? '')?.[1];
      if (claim.status !== 200 || !token) throw new Error('Refused');
      // Already refused: the wait below says so.
      const first = await ask(peer, '/me', { token });
      if (first.status === 200) theirName = me.parse(JSON.parse(first.body)).host;
    } catch (error) {
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('FORBIDDEN', error instanceof CertificateMismatch
        ? 'The Mac at this address shows a different certificate from the link. Nothing was sent.'
        : 'That Mac could not be reached. Check that both are on the same network.');
    }
    const shown = clean(name ?? '') || clean(theirName.replace(/\.local$/, '')) || 'Mac';
    const pairing = { name: shown, address: address(peer), stop };
    this.#pairing = pairing;
    void this.#approval(peer, token, shown, stop.signal).then(
      () => { if (this.#pairing === pairing) this.#pairing = undefined; },
      (error: unknown) => {
        if (this.#pairing === pairing) this.#pairing = { ...pairing, error: error instanceof YokaiError ? error.message : 'Pairing did not finish. Try again.' };
      });
    return this.status();
  }

  async #approval(peer: Peer, token: string, name: string, signal: AbortSignal) {
    const until = Date.now() + approvalMs;
    while (Date.now() < until) {
      await delay(this.pollMs, undefined, { signal });
      // A request that fails may work the next time.
      const answer = await ask(peer, '/me', { token, signal }).catch((error: unknown) => {
        if (error instanceof CertificateMismatch) throw error;
        return undefined;
      });
      signal.throwIfAborted();
      if (answer?.status === 401) break;
      if (answer?.status !== 200 || me.parse(JSON.parse(answer.body)).state !== 'paired') continue;
      const id = randomUUID();
      await this.tokens.save(id, token);
      // Pairing again with a Mac replaces what was kept for it.
      const old = this.#machines.filter((machine) => address(machine) === address(peer));
      this.#machines = [...this.#machines.filter((machine) => !old.includes(machine)), { id, name, ...peer }];
      await this.#save();
      await Promise.allSettled(old.map((machine) => this.tokens.remove(machine.id)));
      this.changed();
      return;
    }
    throw new YokaiError('FORBIDDEN', `${name} did not allow this Mac.`);
  }

  cancel() {
    this.#pairing?.stop.abort();
    this.#pairing = undefined;
  }

  async remove(id: string) {
    this.#machines = this.#machines.filter((machine) => machine.id !== id);
    await this.#save();
    await this.tokens.remove(id).catch(() => undefined);
    this.changed();
  }
}
