/** Web pages in a thread's side pane. Electron main owns them, so the service and paired devices never see these calls. */
import { z } from 'zod';

export const workspaceBrowserTabs = ['browser', 'browser-2', 'browser-3', 'browser-4', 'browser-5', 'browser-6', 'browser-7', 'browser-8'] as const;
export type WorkspaceBrowserTab = typeof workspaceBrowserTabs[number];
export function isBrowserTab(value: unknown): value is WorkspaceBrowserTab {
  return (workspaceBrowserTabs as readonly unknown[]).includes(value);
}

export const browserLimits = { address: 2048, title: 256, step: 256, message: 512, chords: 128 } as const;

/** Whether an address is this computer's own, which nobody else can put a page on. */
export function isLocalAddress(address: string) {
  const host = URL.parse(address)?.hostname;
  return host !== undefined && (/^(?:.+\.)?localhost$/.test(host) || /^127(?:\.\d{1,3}){3}$/.test(host) || host === '[::1]');
}

/** What was typed as an address a page can open, or nothing when it is not one. */
export function webAddress(text: string): string | undefined {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) return undefined;
  const local = /^(?:[\w-]+\.)*localhost(?=[:/?#]|$)|^\d{1,3}(?:\.\d{1,3}){3}(?=[:/?#]|$)|^\[[\da-f:.]+\]/i.test(typed);
  const named = /^https?:\/\//i.test(typed);
  // `mailto:me` and `javascript:x` have a scheme; `example.com:8080` has a port.
  if (!named && !local && (!/^[^/?#]+\.[^/?#]+/.test(typed) || /^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(typed))) return undefined;
  const url = URL.parse(named ? typed : `${local ? 'http' : 'https'}://${typed}`);
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return undefined;
  return url.href.length <= browserLimits.address ? url.href : undefined;
}

const target = { sessionId: z.uuid(), slot: z.enum(workspaceBrowserTabs) };
const pixels = z.number().finite().min(-20_000).max(20_000);
const bounds = z.strictObject({ x: pixels, y: pixels, width: z.number().min(1).max(20_000), height: z.number().min(1).max(20_000) });
const address = z.string().max(browserLimits.address);

const pageState = z.strictObject({
  /** Empty until an address is opened. */
  url: z.string(),
  title: z.string().max(browserLimits.title),
  loading: z.boolean(),
  canGoBack: z.boolean(),
  canGoForward: z.boolean(),
  /** Why there is no page to show. */
  failure: z.string().max(browserLimits.message).optional(),
  /** Something the page tried that Yokai stopped. */
  notice: z.string().max(browserLimits.message).optional(),
  /** The agent using the page in the turn that is running. */
  agent: z.strictObject({
    provider: z.enum(['grok', 'codex', 'claude', 'cursor']),
    step: z.string().max(browserLimits.step),
    working: z.boolean(),
    paused: z.boolean(),
  }).optional(),
});
export type BrowserPage = z.infer<typeof pageState>;

export const pageCommands = ['back', 'forward', 'reload', 'stop', 'focus', 'copyAddress', 'openOutside', 'devTools', 'takeOver', 'handBack', 'dismissNotice'] as const;

export const browserActions = {
  /** Makes the page if there is none yet. */
  openPage: { args: z.strictObject(target), result: pageState },
  goToPage: { args: z.strictObject({ ...target, address }), result: z.null() },
  /** Where the page is drawn in the window. Without bounds it is out of sight and keeps running. */
  placePage: { args: z.strictObject({ ...target, bounds: bounds.optional() }), result: z.null() },
  runPage: { args: z.strictObject({ ...target, command: z.enum(pageCommands) }), result: z.null() },
  /** The page as a picture: a data URL, absent when there is nothing to draw. */
  capturePage: { args: z.strictObject(target), result: z.string().optional() },
  closePage: { args: z.strictObject(target), result: z.null() },
  clearBrowsingData: { args: z.undefined(), result: z.null() },
  /** The keys that stay Yokai's while a page has the keyboard. */
  setPageShortcuts: { args: z.strictObject({ chords: z.array(z.string().max(40)).max(browserLimits.chords) }), result: z.null() },
};

export type BrowserActions = {
  [K in keyof typeof browserActions]: {
    args: z.infer<(typeof browserActions)[K]['args']>;
    result: z.infer<(typeof browserActions)[K]['result']>;
  };
};

export const browserEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('state'), ...target, page: pageState }),
  /** A page opened another one for the person. */
  z.strictObject({ kind: z.literal('opened'), ...target }),
  z.strictObject({ kind: z.literal('closed'), ...target }),
  z.strictObject({ kind: z.literal('shortcut'), chord: z.string().max(40) }),
]);
export type BrowserEvent = z.infer<typeof browserEventSchema>;
