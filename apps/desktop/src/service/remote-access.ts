/** The one remote access of this profile. */
import path from 'node:path';
import { remoteConfig } from '../config/constants';
import { RemoteAccess } from './remote/access';
import { launch } from './launch';

const port = process.env[remoteConfig.portEnv];
export const remote = new RemoteAccess({
  folder: path.join(launch().profile, 'remote'),
  ...(port && { port: Number(port) }),
  bind: process.env[remoteConfig.bindEnv],
});
