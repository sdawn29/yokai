/** The browser as agents have it: tools offered over the Yokai MCP server that act on the pages in the thread's side pane. */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { browserLimits, pageSizes, webAddress } from '@yokai/workbench-contract';
import { browserToolLimits as limits } from '../config/constants';
import { siteOf } from '../shared/browse';
import type { BrowseAction, BrowseResult } from '../shared/browse';
import type { TurnContext } from './adapter';

const ref = { type: 'string', pattern: '^e[0-9]{1,6}$', description: 'The element, as browser_read lists it, such as e12.' } as const;
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object' as const, additionalProperties: false, properties, required });
const looks = { readOnlyHint: true, openWorldHint: true };
const acts = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

const refInput = z.string().regex(/^e\d{1,6}$/);
const inputs = {
  browser_open: z.strictObject({ url: z.string().max(browserLimits.address), newTab: z.boolean().optional() }),
  browser_read: z.strictObject({ from: z.int().nonnegative().optional() }),
  browser_click: z.strictObject({ ref: refInput }),
  browser_type: z.strictObject({ ref: refInput, text: z.string().max(limits.typed), submit: z.boolean().optional() }),
  browser_scroll: z.strictObject({ to: z.enum(['up', 'down', 'top', 'bottom']) }),
  browser_picture: z.strictObject({}),
  browser_size: z.strictObject({ size: z.enum(['fit', 'phone', 'tablet', 'desktop']), turned: z.boolean().optional() }),
  browser_console: z.strictObject({ all: z.boolean().optional() }),
  browser_requests: z.strictObject({ all: z.boolean().optional() }),
};
type ToolName = keyof typeof inputs;

export const browserTools = [
  { name: 'browser_open', title: 'Open a page', annotations: acts,
    description: 'Open a web address in Yokai’s browser, which the person sees beside the chat. Works for local development servers and for websites. The person may be asked to allow a site the first time.',
    inputSchema: object({ url: { type: 'string', maxLength: browserLimits.address }, newTab: { type: 'boolean', description: 'Keep the current page and open another tab.' } }, ['url']) },
  { name: 'browser_read', title: 'Read the page', annotations: looks,
    description: 'Read the open page as text: its headings and words, and every link, button and field with a ref such as [e12] to use in browser_click and browser_type. Call it after a page changes. A long page comes in parts.',
    inputSchema: object({ from: { type: 'integer', minimum: 0, description: 'Where to go on from, as the last part said.' } }) },
  { name: 'browser_click', title: 'Click', annotations: acts,
    description: 'Click a link, button, checkbox or other element of the open page.', inputSchema: object({ ref }, ['ref']) },
  { name: 'browser_type', title: 'Type', annotations: acts,
    description: 'Put text in a field of the open page, in place of what it holds. For a list of choices, pass the choice. Dates are written as 2026-12-31. submit presses Enter afterwards.',
    inputSchema: object({ ref, text: { type: 'string', maxLength: limits.typed }, submit: { type: 'boolean' } }, ['ref', 'text']) },
  { name: 'browser_scroll', title: 'Scroll', annotations: looks,
    description: 'Scroll the open page by most of a screen, or to its top or bottom.', inputSchema: object({ to: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] } }, ['to']) },
  { name: 'browser_picture', title: 'Take a picture', annotations: looks,
    description: 'See the part of the open page that is in view, as a picture. Use it to check how something looks; browser_read is better for finding and reading things.', inputSchema: object({}) },
  { name: 'browser_size', title: 'Change the page size', annotations: looks,
    description: `Show the open page as wide as a phone (${pageSizes.phone.width}), a tablet (${pageSizes.tablet.width}) or a desktop window (${pageSizes.desktop.width}), to check its layout, or fit it to the side pane again. A phone and a tablet also have touch, no hover, and the user agent of Chrome on Android. It stays until it is changed.`,
    inputSchema: object({ size: { type: 'string', enum: ['fit', 'phone', 'tablet', 'desktop'] }, turned: { type: 'boolean', description: 'A phone or tablet on its side.' } }, ['size']) },
  { name: 'browser_console', title: 'Read the console', annotations: looks,
    description: 'Read the warnings and errors the open page has logged since it opened.',
    inputSchema: object({ all: { type: 'boolean', description: 'Everything it logged, not only warnings and errors.' } }) },
  { name: 'browser_requests', title: 'Read the requests', annotations: looks,
    description: 'List the network requests of the open page that failed, with method, address and status. Use it when a page does not load its data or a form does not save. Bodies are not included.',
    inputSchema: object({ all: { type: 'boolean', description: 'Every request it finished, not only those that failed.' } }) },
] as const satisfies readonly { name: ToolName; [key: string]: unknown }[];

export const isBrowserTool = (name: string): name is ToolName => Object.hasOwn(inputs, name);

const started: Record<ToolName, string> = {
  browser_open: 'Opening a page', browser_read: 'Reading the page', browser_click: 'Clicking on the page', browser_type: 'Typing on the page',
  browser_scroll: 'Scrolling the page', browser_picture: 'Taking a picture of the page', browser_size: 'Changing the page size', browser_console: 'Reading the console',
  browser_requests: 'Reading the requests',
};
const missed: Record<ToolName, string> = {
  browser_open: 'Could not open the page', browser_read: 'Could not read the page', browser_click: 'Could not click', browser_type: 'Could not type',
  browser_scroll: 'Could not scroll', browser_picture: 'Could not take a picture', browser_size: 'Could not change the page size', browser_console: 'Could not read the console',
  browser_requests: 'Could not read the requests',
};
const shown = (url: string) => url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '').slice(0, 160);

export interface ToolAnswer { text?: string; error?: string; image?: { data: string; mimeType: string } }

/** One call, from its row in the reply to the question about its site. */
export async function callBrowserTool(name: ToolName, args: unknown, agent: string, context: TurnContext, signal: AbortSignal): Promise<ToolAnswer> {
  const { browser } = context;
  if (!browser) return { error: 'The browser is not available here.' };
  const input = inputs[name].safeParse(args ?? {});
  if (!input.success) return { error: `Invalid arguments: ${input.error.issues.map(({ path, message }) => `${path.join('.') || 'input'}: ${message}`).join('; ').slice(0, 400)}` };
  let action = { type: name.slice('browser_'.length), ...input.data } as BrowseAction;
  if (action.type === 'open') {
    const url = webAddress(action.url);
    if (!url) return { error: 'Pass an http or https address without a user name or password.' };
    action = { ...action, url };
  }
  const id = randomUUID();
  const target = action.type === 'open' ? shown(action.url) : undefined;
  context.emitTool?.({ id, name, kind: 'browse', status: 'in_progress', title: target ? `Opening ${target}` : started[name] });
  const fail = (error: string, title = target ? `Could not open ${target}` : missed[name]): ToolAnswer => {
    context.emitTool?.({ id, status: 'failed', title, output: error });
    return { error };
  };
  try {
    // What the agent did, when all that is left is whether it may see where that led.
    let acted = false;
    let host: string | undefined;
    // Every site on the way may ask once.
    for (let asks = 0; asks < 5; asks++) {
      const result: BrowseResult = await browser.act(acted ? { type: 'read' } : action, signal);
      signal.throwIfAborted();
      if (result.kind === 'ended') return fail('Tool call cancelled.');
      if (result.kind === 'failed') return fail(result.message);
      if (result.kind === 'done') {
        const title = !acted ? result.title : target ? `Opened ${target}` : `Went to ${host}`;
        context.emitTool?.({ id, status: 'completed', title });
        return { text: acted ? `Done. The page is now on another site, which the person allowed.\n${result.text}` : result.text, image: result.image };
      }
      host = URL.parse(result.url)?.host.replace(/^www\./, '');
      // A name too long to show whole cannot be judged by the person.
      if (!host || host.length > 240) return fail('That site cannot be used.');
      const site = siteOf(result.url)!;
      const decision = browser.refused.has(site) ? 'denied' : await context.requestApproval(`Use ${host}?`, undefined, signal, 'site', {
        reason: `${agent} can read, click and type on this site. Where you are signed in, it acts as you.`,
        fields: [{ name: 'Page', value: result.url }],
      });
      signal.throwIfAborted();
      if (decision !== 'approved') {
        browser.refused.add(site);
        return fail(`${acted || result.acted ? 'The page went to another site. ' : ''}The person did not allow ${host}. Do not try to reach it another way.`, `Not allowed to use ${host}`);
      }
      browser.allow(result.url);
      acted ||= result.acted;
    }
    return fail('The page kept moving to other sites.');
  } catch (error) {
    fail(signal.aborted ? 'Tool call cancelled.' : 'The browser could not do that.');
    throw error;
  }
}
