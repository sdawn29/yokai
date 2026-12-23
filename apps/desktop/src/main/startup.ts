/** Imported first by index.ts: the backend's modules need the profile and the launch details as they load. */
import { app } from 'electron';
import { setLaunch } from '../service/launch';

app.setName('Yokai');

export const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);

setLaunch({
  profile: app.getPath('userData'), appFolder: app.getAppPath(), version: app.getVersion(),
  electron: process.versions.electron, chrome: process.versions.chrome, systemVersion: process.getSystemVersion(),
});
