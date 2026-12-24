import type { DesktopApi } from '@yokai/workbench-contract';
import { workbenchBridge } from '@yokai/workbench-contract/channels';
import { phoneQuery } from '../config/constants';
import { browserClient } from './browser-client';
import { createDesktopClient } from './desktop-client';
import { createRemoteBridge } from './remote-bridge';

declare global {
  interface Window { [workbenchBridge]?: DesktopApi }
}

/** A paired phone or browser: the Mac serves the app over HTTPS and there is no preload. */
export const remote = !window[workbenchBridge] && location.protocol === 'https:';
/** A paired device with a phone's width. The desktop window keeps its own layout however narrow it is. */
export const onPhone = () => remote && window.matchMedia(phoneQuery).matches;
const bridge = window[workbenchBridge] ?? (remote ? createRemoteBridge() : undefined);
export const nativeTrafficLights = bridge?.nativeTrafficLights === true;
export function subscribeToFullscreen(listener: (value: boolean) => void) {
  return bridge?.onFullscreenChanged(listener);
}
export const workbenchClient = bridge ? createDesktopClient(bridge) : browserClient;
