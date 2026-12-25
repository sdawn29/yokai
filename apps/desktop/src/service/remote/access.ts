/** Remote access as a whole: whether it is on, the listener while it is, and who is paired. */
import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { encode } from 'uqr';
import { YokaiError } from '@yokai/workbench-contract';
import type { PairingCode, RemoteAccessStatus } from '@yokai/workbench-contract';
import { remoteConfig } from '../../config/constants';
import { ensureCertificate } from './certificate';
import { DeviceStore } from './devices';
import { Pairing } from './pairing';
import type { RemoteApp } from './app';
import type { Approve } from './pairing';
import { createRemoteServer, isPrivateAddress } from './server';


/** A Mac answers for its own name at once, if it answers at all. */
const resolveMs = 1_500;

const resolveName = async (name: string) => {
  let late: NodeJS.Timeout | undefined;
  await Promise.race([lookup(name), new Promise((_, reject) => { late = setTimeout(reject, resolveMs); })]).finally(() => clearTimeout(late));
};

/**
 * The `.local` name, which stays when the address changes. Some managed Macs do not answer to it,
 * and are then reached by their address on the network card (`en`), which a VPN's is not.
 */
export async function reachableHost(name: string, resolve: (name: string) => Promise<unknown> = resolveName, interfaces = networkInterfaces()) {
  if (await resolve(name).then(() => true, () => false)) return name;
  const card = Object.entries(interfaces).filter(([id]) => id.startsWith('en')).flatMap(([, addresses]) => addresses ?? [])
    .find(({ family, internal, address }) => family === 'IPv4' && !internal && !address.startsWith('169.254.') && isPrivateAddress(address));
  return card?.address ?? name;
}

export async function localHost() {
  const { stdout } = await promisify(execFile)('/usr/sbin/scutil', ['--get', 'LocalHostName'], { timeout: 5_000 });
  return reachableHost(`${stdout.trim().toLowerCase()}.local`);
}

export class RemoteAccess {
  #enabled = false;
  #listening?: { server: Server; host: string; address: string; fingerprint: string };
  #error?: string;
  #devices: DeviceStore;
  #pairing: Pairing;
  /** Turning on and off take turns. */
  #last: Promise<unknown> = Promise.resolve();

  /** Set before listening. Without it a paired device has nothing to open. */
  app?: RemoteApp;

  constructor(private readonly options: {
    folder: string;
    hostName?: () => Promise<string>;
    port?: number;
    /** All interfaces unless a test says otherwise. */
    bind?: string;
  }) {
    this.#devices = new DeviceStore(path.join(options.folder, 'devices.json'));
    this.#pairing = new Pairing(this.#devices);
  }

  status(): RemoteAccessStatus {
    return {
      enabled: this.#enabled, devices: this.#devices.list(),
      ...(this.#listening && { address: this.#listening.address }),
      ...(this.#enabled && this.#error && { error: this.#error }),
    };
  }

  listening() {
    return Boolean(this.#listening);
  }

  #turn<T>(run: () => Promise<T>) {
    const next = this.#last.then(run, run);
    this.#last = next.catch(() => {});
    return next;
  }

  /** Takes up where the last run left off. */
  resume() {
    return this.#turn(async () => {
      this.#devices.load();
      this.#enabled = await readFile(path.join(this.options.folder, 'remote.json'), 'utf8')
        .then((text) => (JSON.parse(text) as { enabled?: unknown }).enabled === true, () => false);
      if (this.#enabled) await this.#listen();
    });
  }

  setEnabled(enabled: boolean) {
    return this.#turn(async () => {
      await mkdir(this.options.folder, { recursive: true, mode: 0o700 });
      await writeFile(path.join(this.options.folder, 'remote.json'), JSON.stringify({ enabled }), { mode: 0o600 });
      this.#enabled = enabled;
      if (enabled) await this.#listen();
      else await this.#unlisten();
    });
  }

  #host() {
    return (this.options.hostName ?? localHost)();
  }

  /** Records why it cannot listen instead of failing, so the setting can be seen and turned off. */
  async #listen() {
    if (this.#listening) return;
    this.#error = undefined;
    const port = this.options.port ?? remoteConfig.port;
    try {
      const name = await this.#host();
      const tls = await ensureCertificate(this.options.folder, name);
      let bound = port;
      const server = createRemoteServer({
        tls, hostName: name, pairing: this.#pairing, app: this.app,
        names: () => [name, 'localhost', '127.0.0.1'].map((host) => `${host}:${bound}`),
      });
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, this.options.bind, () => { server.off('error', reject); resolve(); });
      });
      // A later failure of the listener must not end the service.
      server.on('error', () => {});
      bound = (server.address() as AddressInfo).port;
      this.#listening = { server, host: name, address: `https://${name}:${bound}`, fingerprint: new X509Certificate(tls.cert).fingerprint256 };
    } catch (error) {
      this.#error = (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
        ? `Another app is using port ${port}.` : 'Yokai could not set up a secure connection.';
    }
  }

  async #unlisten() {
    this.#pairing.cancel();
    const listening = this.#listening;
    if (!listening) return;
    this.#listening = undefined;
    listening.server.closeAllConnections();
    await new Promise((resolve) => { listening.server.close(resolve); });
  }

  startPairing(approve: Approve): Promise<PairingCode> {
    return this.#turn(async () => {
      // The address can have changed since listening began, and the certificate has to name it.
      if (this.#listening && await this.#host().catch(() => this.#listening!.host) !== this.#listening.host) {
        await this.#unlisten();
        await this.#listen();
      }
      if (!this.#listening) throw new YokaiError('INVALID_REQUEST', 'Turn on remote access first.');
      const { code, expiresAt } = this.#pairing.start(approve);
      const url = `${this.#listening.address}/pair#${code}`;
      // Another Mac pins the certificate from the link, where a browser can only ask the person to accept it.
      const machineLink = `${this.#listening.address}/pair#code=${code}&cert=${this.#listening.fingerprint.replaceAll(':', '')}`;
      return { url, machineLink, expiresAt, rows: encode(url, { border: 0 }).data.map((row) => row.map((dark) => dark ? '1' : '0').join('')) };
    });
  }

  cancelPairing() {
    this.#pairing.cancel();
  }

  removeDevice(id: string) {
    this.#devices.remove(id);
    this.app?.revoke((token) => this.#pairing.state(token)?.state === 'paired');
  }

  /** Stops listening and leaves the setting on, for the next run. */
  close() {
    return this.#turn(() => this.#unlisten());
  }
}
