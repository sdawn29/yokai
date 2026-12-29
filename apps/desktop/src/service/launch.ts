/** What the app that started the backend knows and the backend cannot ask Electron for. */
export interface Launch {
  profile: string; appFolder: string; version: string;
  electron: string; chrome: string; systemVersion: string;
}

let started: Launch | undefined;

/** Call before runtime.ts is loaded: its stores need the profile folder as they are made. */
export function setLaunch(value: Launch) { started = value; }

export function launch() {
  if (!started) throw new Error('The backend was loaded before setLaunch.');
  return started;
}
