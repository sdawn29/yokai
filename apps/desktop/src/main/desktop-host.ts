/** The desktop as this window has it: dialogs, clipboard, shell, notifications, badge and theme. */
import { once } from 'node:events';
import { isDeepStrictEqual } from 'node:util';
import { app, clipboard, dialog, nativeImage, nativeTheme, Notification, powerSaveBlocker, shell, systemPreferences, BrowserWindow } from 'electron';
import { createTheme, defaultPreferences } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';
import type { DesktopState, Host } from '../service/host';
import type { BrowserPages } from './browser';
import { confirmOver } from './confirmation-view';

/** Call before the window loads: a question waits for that. Once the signal ends, every question is answered no. */
export function desktopHost(owner: BrowserWindow, signal: AbortSignal, pages: BrowserPages): Host {
  const loaded = once(owner.webContents, 'did-finish-load', { signal }).catch(() => {});
  const canAsk = async () => { await loaded; return !signal.aborted; };
  // The Electron modules are read at each call, so a test can replace what one does.
  return {
    confirm: async (question) => await canAsk() && confirmOver(owner, question, currentTheme(), signal),
    async chooseFolders({ title, buttonLabel, multiple, create }) {
      if (!await canAsk()) return undefined;
      const choice = await dialog.showOpenDialog(owner, {
        title, ...(buttonLabel && { buttonLabel }),
        properties: ['openDirectory', ...(multiple ? ['multiSelections' as const] : []), ...(create ? ['createDirectory' as const] : [])],
      });
      return choice.canceled || !choice.filePaths.length ? undefined : choice.filePaths;
    },
    async chooseFile(options) {
      if (!await canAsk()) return undefined;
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
    browse: (request) => pages.browse(request),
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

/** The saved theme for the page's loading screen, which is drawn before the page has the preferences. */
export function startupStyle() {
  const { canvas, ink, muted } = currentTheme().colors;
  return `.startup { --color-canvas: ${canvas}; --color-ink: ${ink}; --color-muted: ${muted}; }`
    + (themed?.motion === 'reduced' ? ' .startup * { animation-duration: 1ms !important; animation-iteration-count: 1 !important; }' : '');
}

/** Whether movement should be left out: chosen in Settings, or asked for by the system. */
export const reducedMotion = () => themed?.motion === 'reduced' || systemPreferences.getAnimationSettings().prefersReducedMotion;

let awake: number | undefined;
let badge = 0;

export function applyTheme(preferences: Preferences) {
  // Sent on every change to a turn, so the theme is only redone when a preference changed.
  if (isDeepStrictEqual(themed, preferences)) return;
  themed = preferences;
  nativeTheme.themeSource = preferences.theme;
  const { canvas } = currentTheme().colors;
  for (const open of BrowserWindow.getAllWindows()) open.setBackgroundColor(canvas);
}

/** Keeps the theme, the badge and the computer's sleep in step with the service. */
export function applyDesktopState({ preferences, running, needingAnswer }: DesktopState) {
  applyTheme(preferences);
  const busy = preferences.keepAwake && running > 0;
  if (busy && awake === undefined) awake = powerSaveBlocker.start('prevent-app-suspension');
  else if (!busy && awake !== undefined) {
    powerSaveBlocker.stop(awake);
    awake = undefined;
  }
  const count = preferences.dockBadge ? needingAnswer : 0;
  if (count !== badge) app.setBadgeCount(badge = count);
}
