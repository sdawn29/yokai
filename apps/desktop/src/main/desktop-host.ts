/** The desktop as this window has it: dialogs, clipboard, shell, notifications, badge and theme. */
import { app, clipboard, dialog, nativeImage, nativeTheme, Notification, powerSaveBlocker, shell, BrowserWindow } from 'electron';
import { createTheme, defaultPreferences } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';
import type { DesktopState, Host } from '../service/host';
import { confirmOver } from './confirmation-view';

export function desktopHost(owner: BrowserWindow): Host {
  // The Electron modules are read at each call, so a test can replace what one does.
  return {
    confirm: (question) => confirmOver(owner, question, currentTheme()),
    async chooseFolders({ title, buttonLabel, multiple, create }) {
      const choice = await dialog.showOpenDialog(owner, {
        title, ...(buttonLabel && { buttonLabel }),
        properties: ['openDirectory', ...(multiple ? ['multiSelections' as const] : []), ...(create ? ['createDirectory' as const] : [])],
      });
      return choice.canceled || !choice.filePaths.length ? undefined : choice.filePaths;
    },
    async chooseFile(options) {
      const choice = await dialog.showOpenDialog(owner, { ...options, properties: ['openFile'] });
      return choice.canceled ? undefined : choice.filePaths[0];
    },
    copyText: async (text) => { await clipboard.writeText(text); },
    openLink: (url) => shell.openExternal(url),
    openFolder: async (folder) => !await shell.openPath(folder),
    showInFolder: async (file) => { shell.showItemInFolder(file); },
    trash: (file) => shell.trashItem(file),
    async notify({ title, body, silent, onlyUnfocused }) {
      if (!Notification.isSupported()) return false;
      if (onlyUnfocused && !owner.isDestroyed() && owner.isFocused()) return true;
      const notification = new Notification({ title, body, silent });
      notification.on('click', () => {
        if (owner.isDestroyed()) return;
        if (owner.isMinimized()) owner.restore();
        owner.show();
        owner.focus();
      });
      notification.show();
      return true;
    },
    async appIcon(location) {
      // A thumbnail of an app is its own icon on macOS and Windows; getFileIcon gives only a generic one for a macOS app.
      const image = await (process.platform === 'linux' ? app.getFileIcon(location) : nativeImage.createThumbnailFromPath(location, { width: 64, height: 64 })).catch(() => undefined);
      return image && !image.isEmpty() ? image.resize({ width: 64, height: 64 }).toDataURL() : undefined;
    },
  };
}

let themed: Preferences | undefined;

/** The theme on screen, for what is drawn outside the workbench page. */
export function currentTheme() {
  const mode = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  return createTheme((themed ?? defaultPreferences).themes[mode], mode);
}

let awake: number | undefined;
let badge = 0;

/** Keeps the theme, the badge and the computer's sleep in step with the backend. */
export function applyDesktopState({ preferences, running, needingAnswer }: DesktopState) {
  // Published on every change to a turn, so the theme is only redone when a preference changed.
  if (themed !== preferences) {
    themed = preferences;
    nativeTheme.themeSource = preferences.theme;
    const { canvas } = currentTheme().colors;
    for (const open of BrowserWindow.getAllWindows()) open.setBackgroundColor(canvas);
  }
  const busy = preferences.keepAwake && running > 0;
  if (busy && awake === undefined) awake = powerSaveBlocker.start('prevent-app-suspension');
  else if (!busy && awake !== undefined) {
    powerSaveBlocker.stop(awake);
    awake = undefined;
  }
  const count = preferences.dockBadge ? needingAnswer : 0;
  if (count !== badge) app.setBadgeCount(badge = count);
}
