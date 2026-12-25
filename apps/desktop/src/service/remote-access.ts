/** The one remote access of this profile, and the Macs it is paired with. */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { remoteConfig } from '../config/constants';
import { macKeychain } from '../extension/keychain';
import { RemoteAccess } from './remote/access';
import { Machines } from './remote/machines';
import { SshSetup } from './remote/ssh-setup';
import { ThreadList } from './remote/saved-threads';
import { launch } from './launch';

const port = process.env[remoteConfig.portEnv];
export const remote = new RemoteAccess({
  folder: path.join(launch().profile, 'remote'),
  ...(port && { port: Number(port) }),
  bind: process.env[remoteConfig.bindEnv],
});

export const machines = new Machines(path.join(launch().profile, 'machines.json'),
  macKeychain(createHash('sha256').update(launch().profile).digest('hex'), 'paired machines'));
export const machineThreads = new ThreadList(path.join(launch().profile, 'machine-threads.json'));
// The app folder is apps/desktop, so the checkout is two above it.
export const sshSetup = new SshSetup(machines, path.resolve(launch().appFolder, '../..'));
