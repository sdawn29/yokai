/** What the whole main process shares: its stores, its one window, and whether it is closing. */
import path from 'node:path';
import { app, BrowserWindow, dialog, nativeTheme } from 'electron';
import { ProjectStore } from '../projects/project-store';
import { createTheme, YokaiError } from '@yokai/workbench-contract';
import { SettingsStore } from '../config/settings-store';
import { PreferencesStore } from '../config/preferences-store';
import { createLog } from './log';
import { WorkbenchDatabase } from '../storage/workbench-database';
import { FolderTrust } from '../projects/folder-trust';
import { settingsStorage } from '../config/constants';

app.setName('Yokai');

export const primary = app.requestSingleInstanceLock();
if (!primary) app.exit(0);
export const storage = new WorkbenchDatabase(path.join(app.getPath('userData'), 'workbench'));
export const projects = new ProjectStore(storage);
export const folderTrust = new FolderTrust(path.join(app.getPath('userData'), 'trusted-folders.json'));
/** Empty folders Yokai made itself, to ask an agent what it offers without running it in anyone's files. */
export const ownFolders = new Set<string>();

export let window: BrowserWindow | undefined;
export let quitting = false;
export function setWindow(next: BrowserWindow | undefined) { window = next; }
export function startQuitting() { quitting = true; }

export const settings = new SettingsStore(path.join(app.getPath('userData'), ...settingsStorage.location));
export const dataFolder = path.join(app.getPath('userData'), 'workbench');
export const logFolder = path.join(app.getPath('userData'), 'logs');
export const preferences = new PreferencesStore(path.join(dataFolder, 'preferences.json'));
export const log = createLog(logFolder);

/** The theme on screen, for what is drawn outside the workbench page. */
export function currentTheme() {
  const mode = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  return createTheme(preferences.get().themes[mode], mode);
}

/** One dialog at a time. */
export const dialogs = { open: false };

export function ensureSettingsWritable() {
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing.');
}

/** A dialog of the app's own about its data, one at a time with every other dialog. */
export async function withDialog<T>(invoke: (owner: BrowserWindow) => Promise<T>) {
  const owner = window;
  if (!owner || owner.isDestroyed() || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (dialogs.open) throw new YokaiError('BUSY', 'Another dialog is open.');
  dialogs.open = true;
  try {
    return await invoke(owner);
  } finally {
    dialogs.open = false;
  }
}

export async function selectFolders(title: string, buttonLabel: string, multiple = false) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (dialogs.open) throw new YokaiError('BUSY', 'A folder dialog is already open.');
  dialogs.open = true;
  try {
    const choice = await dialog.showOpenDialog(owner, {
      title, buttonLabel, properties: multiple ? ['openDirectory', 'multiSelections'] : ['openDirectory'],
    });
    if (choice.canceled || owner.isDestroyed() || quitting || !choice.filePaths.length) return;
    return choice.filePaths;
  } finally {
    dialogs.open = false;
  }
}
