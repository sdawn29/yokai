/** Squirrel, macOS's part of Electron's updater. It downloads by itself and says nothing of how far it is, so Yokai gives it a file it already has. */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { autoUpdater } from 'electron';
import { YokaiError } from '@yokai/workbench-contract';
import { appUpdateConfig } from '../config/constants';
import type { Package } from './app-updates';

// Without a listener an error of the updater would end Yokai, and one may come after nobody waits for it.
autoUpdater.on('error', (error) => { console.error('The updater failed:', error.message); });

/** Unpacks the app and checks that whoever signed this Yokai signed it too. Once done, it replaces this one when Yokai quits. */
export async function prepareUpdate({ version, file, bytes, sha256 }: Package, signal: AbortSignal) {
  const feed = path.join(path.dirname(file), 'feed.json');
  await writeFile(feed, JSON.stringify({
    currentRelease: version,
    releases: [{ version, updateTo: { version, name: version, url: pathToFileURL(file).href, sha256, size: bytes } }],
  }));
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const failed = (reason: string) => {
      if (reason) console.error('The update could not be prepared:', reason);
      settle(() => reject(new YokaiError('INTERNAL', 'The new version could not be prepared, or is not signed as this one is. Yokai was not changed.')));
    };
    const onError = () => failed('');
    const onNone = () => failed('no update in the feed');
    const onReady = () => settle(resolve);
    const onAbort = () => settle(() => reject(signal.reason as Error));
    const limit = setTimeout(() => failed('it took too long'), appUpdateConfig.prepareMs);
    const settle = (end: () => void) => {
      clearTimeout(limit);
      autoUpdater.off('error', onError);
      autoUpdater.off('update-not-available', onNone);
      autoUpdater.off('update-downloaded', onReady);
      signal.removeEventListener('abort', onAbort);
      end();
    };
    autoUpdater.on('error', onError);
    autoUpdater.on('update-not-available', onNone);
    autoUpdater.on('update-downloaded', onReady);
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      autoUpdater.setFeedURL({ url: pathToFileURL(feed).href, serverType: 'json' });
      autoUpdater.checkForUpdates();
    } catch (error) {
      failed(error instanceof Error ? error.message : 'unknown');
    }
  });
}

/** Closes Yokai and opens the new version. Call once everything is saved. */
export function restartIntoUpdate(failed: () => void) {
  autoUpdater.once('error', failed);
  autoUpdater.quitAndInstall();
}
