import { useSyncExternalStore } from 'react';
import type { DesktopApi } from '@yokai/workbench-contract';
import { workbenchBridge } from '@yokai/workbench-contract/channels';
import { phoneQuery } from '../config/constants';
import { createAppUpdateClient } from './app-updates';
import { browserClient } from './browser-client';
import { createDesktopClient } from './desktop-client';
import { createPageClient } from './pages';
import { createRemoteBridge } from './remote-bridge';

declare global {
  interface Window { [workbenchBridge]?: DesktopApi }
}

/** A paired phone or browser: the Mac serves the app over HTTPS and there is no preload. */
export const remote = !window[workbenchBridge] && location.protocol === 'https:';
/** A paired device with a phone's width. The desktop window keeps its own layout however narrow it is. */
export const onPhone = () => remote && window.matchMedia(phoneQuery).matches;
/** Puts the phone's sizes on the whole page, as menus and dialogs are drawn outside the workspace. Called before anything is drawn. */
export function markPhone() {
  const mark = () => document.documentElement.toggleAttribute('data-phone', onPhone());
  mark();
  window.matchMedia(phoneQuery).addEventListener('change', mark);
}
/** The same, kept up to date as the device is turned or its window resized. */
export const usePhone = () => useSyncExternalStore((changed) => {
  const query = window.matchMedia(phoneQuery);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}, onPhone);
const bridge = window[workbenchBridge] ?? (remote ? createRemoteBridge() : undefined);
export const nativeTrafficLights = bridge?.nativeTrafficLights === true;
export function subscribeToFullscreen(listener: (value: boolean) => void) {
  return bridge?.onFullscreenChanged(listener);
}
/** Web pages in the side pane. Only the desktop window can draw them. */
export const pageClient = window[workbenchBridge] && createPageClient(window[workbenchBridge].browser);
/** Updates of Yokai itself, which only the window on its own Mac can start. */
export const appUpdateClient = window[workbenchBridge] && createAppUpdateClient(window[workbenchBridge].appUpdates);
export const workbenchClient = bridge ? createDesktopClient(bridge) : browserClient;
