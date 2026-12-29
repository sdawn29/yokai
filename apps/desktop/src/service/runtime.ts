/** What the whole backend shares: its stores, and whether it is closing. */
import { homedir } from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../projects/project-store';
import { YokaiError } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { PreferencesStore } from '../config/preferences-store';
import { createLog } from './log';
import { WorkbenchDatabase } from '../storage/workbench-database';
import { isThreadFolder } from '../projects/thread-folders';
import { FileSnapshots } from '../projects/file-snapshots';
import { FolderTrust } from '../projects/folder-trust';
import { settingsStorage } from '../config/constants';
import { withDialog } from './host';
import { launch } from './launch';
import { appId } from '../shared/app-name';

const { profile } = launch();
/** Outside the profile, so an agent working in a checkout is not working among Yokai's own files. */
export const cloneFolder = path.join(homedir(), 'Developer');
export const worktreeFolder = path.join(homedir(), `.${appId}`, 'worktrees');
export const snapshots = new FileSnapshots(path.join(profile, 'workbench', 'snapshots'));
export const storage = new WorkbenchDatabase(path.join(profile, 'workbench'));
export const projects = new ProjectStore(storage);
export const folderTrust = new FolderTrust(path.join(profile, 'trusted-folders.json'));
folderTrust.isOwn = isThreadFolder;
/** Empty folders Yokai made itself, to ask an agent what it offers without running it in anyone's files. */
export const ownFolders = new Set<string>();

export let quitting = false;
export function startQuitting() { quitting = true; }

export const settings = new SettingsStore(path.join(profile, ...settingsStorage.location));
export const dataFolder = path.join(profile, 'workbench');
export const logFolder = path.join(profile, 'logs');
export const preferences = new PreferencesStore(path.join(dataFolder, 'preferences.json'));
export const log = createLog(logFolder);

export function ensureSettingsWritable() {
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing.');
}

export function selectFolders(title: string, buttonLabel: string, options: { multiple?: boolean; create?: boolean } = {}) {
  return withDialog((host) => host.chooseFolders({ title, buttonLabel, ...options }), 'A folder dialog is already open.');
}
