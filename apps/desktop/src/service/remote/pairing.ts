import { randomBytes, timingSafeEqual } from 'node:crypto';
import { hashToken } from './devices';
import type { DeviceStore } from './devices';

export const codeMs = 5 * 60_000;
const approvalMs = 2 * 60_000;

/** Asks the person at the Mac. Nothing that arrives over the network can answer. */
export type Approve = (name: string) => Promise<boolean>;

/** A name from the network is shown as text only, without control characters that could drive a terminal. */
const deviceName = (name: string) => name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 40).trim() || 'Phone';

/** One code at a time, and the devices that claimed one and wait to be approved. Nothing here is saved. */
export class Pairing {
  #offer?: { code: string; expiresAt: number; approve: Approve };
  #waiting = new Set<string>();

  constructor(private readonly devices: DeviceStore, private readonly now: () => number = Date.now) {}

  start(approve: Approve) {
    const code = randomBytes(16).toString('base64url');
    const expiresAt = this.now() + codeMs;
    this.#offer = { code, expiresAt, approve };
    return { code, expiresAt };
  }

  cancel() {
    this.#offer = undefined;
  }

  /** Spends the code. The token works once the person at the Mac says yes. */
  claim(code: string, name: string): { token: string } | undefined {
    const offer = this.#offer;
    if (!offer || this.now() >= offer.expiresAt) return undefined;
    const [given, wanted] = [Buffer.from(code), Buffer.from(offer.code)];
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return undefined;
    this.#offer = undefined;
    const token = randomBytes(32).toString('base64url');
    const hash = hashToken(token);
    this.#waiting.add(hash);
    const late = setTimeout(() => this.#waiting.delete(hash), approvalMs);
    late.unref();
    const shown = deviceName(name);
    void offer.approve(shown).then((allowed) => {
      // Gone from the set: it waited too long.
      if (this.#waiting.delete(hash) && allowed) this.devices.add(shown, token, this.now());
    }, () => this.#waiting.delete(hash)).finally(() => clearTimeout(late));
    return { token };
  }

  state(token: string): { state: 'waiting' } | { state: 'paired'; name: string } | undefined {
    const device = this.devices.find(token, this.now());
    if (device) return { state: 'paired', name: device.name };
    return this.#waiting.has(hashToken(token)) ? { state: 'waiting' } : undefined;
  }
}
