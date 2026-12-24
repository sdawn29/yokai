import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { RemoteDevice } from '@yokai/workbench-contract';

export const maxDevices = 50;
/** Saving the last use on every request would rewrite the file every few seconds. */
const touchMs = 60_000;

const saved = z.array(z.strictObject({
  id: z.uuid(), name: z.string(), approvedAt: z.number(), lastUsedAt: z.number(), hash: z.string(),
})).max(maxDevices);

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** The approved devices. Only a hash of each token is kept. */
export class DeviceStore {
  #devices: z.infer<typeof saved> = [];
  constructor(private readonly file: string) {}

  load() {
    try {
      this.#devices = saved.parse(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The paired devices could not be read');
      this.#devices = [];
    }
  }

  #save() {
    mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    writeFileSync(this.file + '.next', JSON.stringify(this.#devices), { mode: 0o600 });
    renameSync(this.file + '.next', this.file);
  }

  list(): RemoteDevice[] {
    return this.#devices.map(({ id, name, approvedAt, lastUsedAt }) => ({ id, name, approvedAt, lastUsedAt }));
  }

  add(name: string, token: string, now: number) {
    if (this.#devices.length >= maxDevices) return false;
    this.#devices.push({ id: randomUUID(), name, approvedAt: now, lastUsedAt: now, hash: hashToken(token) });
    this.#save();
    return true;
  }

  /** The device that holds this token, which counts as used now. */
  find(token: string, now = Date.now()) {
    const hash = hashToken(token);
    const device = this.#devices.find((item) => item.hash === hash);
    if (device && now - device.lastUsedAt >= touchMs) {
      device.lastUsedAt = now;
      this.#save();
    }
    return device;
  }

  remove(id: string) {
    this.#devices = this.#devices.filter((device) => device.id !== id);
    this.#save();
  }
}
