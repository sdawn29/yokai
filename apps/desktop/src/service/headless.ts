/** The service on its own, with no desktop app: for a Mac that is reached from other devices. Started by launchd. */
import { readFileSync } from 'node:fs';
import { release } from 'node:os';
import path from 'node:path';
import { controlSocket, profileFolder } from '../shared/profile';
import { setLaunch } from './launch';
import { createLog } from './log';
import { lockProfile } from './profile-lock';
import { serveControl } from './remote/control';

// Set to start this process in Node mode. Agents, Git hooks and shells must not get it.
delete process.env.ELECTRON_RUN_AS_NODE;

async function start() {
  const profile = profileFolder();
  const appFolder = path.resolve(__dirname, '../../../..');
  const lock = lockProfile(profile, 1_000);
  if (!lock) {
    console.error('Yokai is already running. Quit the desktop app first.');
    process.exit(1);
  }
  const { version } = JSON.parse(readFileSync(path.join(appFolder, 'package.json'), 'utf8')) as { version: string };
  setLaunch({
    profile, appFolder, version,
    electron: process.versions.electron ?? '', chrome: process.versions.chrome ?? '', systemVersion: release(),
    helper: process.execPath,
  });
  const backend = await import('./backend.js');
  const { remote } = await import('./remote-access.js');
  const { extensionTokenTarget } = await import('./extensions.js');
  await backend.start();
  backend.startUnattended();
  const closeControl = await serveControl(controlSocket(profile), remote, extensionTokenTarget);
  createLog(path.join(profile, 'logs'))('Running without the desktop app.');

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    closeControl();
    setTimeout(() => { try { backend.save(); } finally { process.exit(0); } }, 9_000);
    void backend.stop().finally(() => { lock.release(); process.exit(0); });
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
}

process.on('unhandledRejection', (error) => console.error('Unhandled rejection', error));
start().catch((error: unknown) => {
  console.error('Yokai could not start', error);
  process.exit(1);
});
