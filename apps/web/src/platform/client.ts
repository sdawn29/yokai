import type { DesktopApi } from '@yokai/workbench-contract';
import { workbenchBridge } from '@yokai/workbench-contract/channels';
import { browserClient } from './browser-client';
import { createDesktopClient } from './desktop-client';

declare global {
  interface Window { [workbenchBridge]?: DesktopApi }
}

const bridge = window[workbenchBridge];
export const nativeTrafficLights = bridge?.nativeTrafficLights === true;
export function subscribeToFullscreen(listener: (value: boolean) => void) {
  return bridge?.onFullscreenChanged(listener);
}
export const workbenchClient = bridge ? createDesktopClient(bridge) : browserClient;
