/** What the service asks of the pages in Electron main when an agent uses the browser. */
import { z } from 'zod';
import { browserLimits, externalAgentProvider, workspaceBrowserTabs } from '@yokai/workbench-contract';

/** An element as `read` listed it, such as `e12`. */
const ref = z.string().regex(/^e\d{1,6}$/);
const text = z.string();

export const browseAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('open'), url: z.string().max(browserLimits.address), newTab: z.boolean().optional() }),
  z.strictObject({ type: z.literal('read'), from: z.int().nonnegative().optional() }),
  z.strictObject({ type: z.literal('click'), ref }),
  z.strictObject({ type: z.literal('type'), ref, text, submit: z.boolean().optional() }),
  z.strictObject({ type: z.literal('scroll'), to: z.enum(['up', 'down', 'top', 'bottom']) }),
  z.strictObject({ type: z.literal('picture') }),
  z.strictObject({ type: z.literal('size'), size: z.enum(['fit', 'phone', 'tablet', 'desktop']), turned: z.boolean().optional() }),
  z.strictObject({ type: z.literal('console'), all: z.boolean().optional() }),
  z.strictObject({ type: z.literal('requests'), all: z.boolean().optional() }),
]);
export type BrowseAction = z.infer<typeof browseAction>;

export const browseRequest = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('act'), sessionId: z.uuid(), provider: externalAgentProvider, action: browseAction,
    /** The sites the agent may use, each as `siteOf` names it. `any` when nothing needs asking. */
    sites: z.union([z.literal('any'), z.array(text)]),
  }),
  /** The turn is over: whatever is waiting stops, and the page is the person's again. */
  z.strictObject({ kind: z.literal('end'), sessionId: z.uuid() }),
  /** The thread is gone, and its pages with it. */
  z.strictObject({ kind: z.literal('close'), sessionId: z.uuid() }),
]);
export type BrowseRequest = z.infer<typeof browseRequest>;

export const browseResult = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('done'), slot: z.enum(workspaceBrowserTabs),
    /** What was done, for the person. */
    title: text,
    /** What the agent is told. */
    text,
    image: z.strictObject({ data: text, mimeType: z.literal('image/jpeg') }).optional(),
  }),
  /** The page is on a site the agent may not use. `acted` when it got there by doing what was asked. */
  z.strictObject({ kind: z.literal('blocked'), url: text, slot: z.enum(workspaceBrowserTabs).optional(), acted: z.boolean() }),
  z.strictObject({ kind: z.literal('failed'), slot: z.enum(workspaceBrowserTabs).optional(), message: text }),
  z.strictObject({ kind: z.literal('ended') }),
]);
export type BrowseResult = z.infer<typeof browseResult>;

/** The site an address is on. `www.` is the same site, and so is moving from http to https, but not back. */
export function siteOf(address: string): string | undefined {
  const url = URL.parse(address);
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) return undefined;
  return `${url.protocol}//${url.host.replace(/^www\./, '')}`;
}

/** What agreeing to an address allows. */
export function sitesAllowedBy(address: string) {
  const site = siteOf(address);
  return !site ? [] : site.startsWith('http:') ? [site, site.replace(/^http:/, 'https:')] : [site];
}
