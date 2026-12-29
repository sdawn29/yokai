/** The private folders Yokai makes for threads that have no project. */
import { mkdir, mkdtemp, realpath, rmdir } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { appId } from '../shared/app-name';

/** Outside the profile, so an agent working here is not working among Yokai's own files. Tests move it. */
const threadFolders = () => process.env.YOKAI_THREADS || path.join(homedir(), `.${appId}`, 'threads');

/** A new, empty folder, named by the day so it can be found later. */
export async function createThreadFolder() {
  await mkdir(threadFolders(), { recursive: true, mode: 0o700 });
  return realpath(await mkdtemp(path.join(threadFolders(), `${new Date().toLocaleDateString('en-CA')}-`)));
}

/** Whether this canonical path is one Yokai made for a thread. */
export function isThreadFolder(folder: string) {
  try {
    return path.dirname(folder) === realpathSync(threadFolders());
  } catch {
    return false;
  }
}

/** Removes a thread's folder only while it is empty, so nothing an agent or the person left there is lost. */
export async function removeThreadFolder(folder: string) {
  if (isThreadFolder(folder)) await rmdir(folder).catch(() => {});
}
