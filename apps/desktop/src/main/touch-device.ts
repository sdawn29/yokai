import type { PageSize } from '@yokai/workbench-contract';

/** The sizes that are a phone or a tablet, which a site is told and which have touch. */
export type TouchDevice = 'phone' | 'tablet';
export const touchDevice = (size: PageSize | undefined): TouchDevice | undefined => size && size.name !== 'desktop' ? size.name : undefined;

type Command = [method: string, params: object];

/** DevTools protocol commands that make a page's browser this device, or itself again. */
export function deviceCommands(device: TouchDevice | undefined, chrome: string): Command[] {
  const major = chrome.split('.', 1)[0]!;
  const mobile = device === 'phone';
  return [
    ['Emulation.setTouchEmulationEnabled', { enabled: Boolean(device), ...(device && { maxTouchPoints: 5 }) }],
    touchForMouse(Boolean(device)),
    // What Chrome says of itself on Android. An empty one gives the page its own back.
    ['Emulation.setUserAgentOverride', device ? {
      userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 ${mobile ? 'Mobile ' : ''}Safari/537.36`,
      platform: 'Linux armv81',
      userAgentMetadata: { brands: [{ brand: 'Chromium', version: major }, { brand: 'Not.A/Brand', version: '99' }], platform: 'Android', platformVersion: '10.0.0', architecture: '', model: 'K', mobile },
    } : { userAgent: '' }],
  ];
}

/** Whether the person's mouse touches the page instead. */
export const touchForMouse = (enabled: boolean): Command => ['Emulation.setEmitTouchEventsForMouse', { enabled, ...(enabled && { configuration: 'mobile' }) }];
