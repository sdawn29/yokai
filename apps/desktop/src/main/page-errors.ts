import { isLocalAddress, pageErrorLimits } from '@yokai/workbench-contract';
import type { PageError } from '@yokai/workbench-contract';
import { quotedText } from './page-script';

/** Another site's query may hold keys. This computer's is what a developer is looking at. */
export function requestAddress(url: string) {
  const at = URL.parse(url);
  return quotedText(at?.search && /^https?:/.test(url) && !isLocalAddress(url) ? `${at.origin}${at.pathname}?(not shown)` : url, 300);
}

/** What went wrong in a page since it was opened, each thing once, for the person to look at. */
export class PageErrors {
  private readonly found = new Map<string, PageError>();

  /** How often Vite could not put each file in place, which it follows with the line it writes when it could. */
  private readonly refused = new Map<string, number>();

  get size() { return this.found.size; }

  list(): PageError[] { return [...this.found.values()]; }

  logged(message: string, source: string, line: number) {
    // Chromium logs these beside the request itself, which says more.
    if (message.startsWith('Failed to load resource:') && /^https?:/.test(source)) return;
    const file = /^\[vite\] Failed to reload (.+?)\. This could/.exec(message)?.[1];
    if (file) this.refused.set(file, (this.refused.get(file) ?? 0) + 1);
    const said = message.trim() || 'An empty error';
    // React names server code `about://React/Server/file:///` and so on, of which the file is what tells.
    const from = /^https?:/.test(source) ? URL.parse(source)?.pathname : source.split('?', 1)[0]!.split('/').at(-1);
    this.add({
      kind: 'console', title: quotedText(said.split('\n', 1)[0]!, pageErrorLimits.title),
      where: from ? quotedText(`${from}:${line}`, pageErrorLimits.where) : '',
      text: `${quotedText(said, pageErrorLimits.text)}${source ? `\n  at ${requestAddress(source)}:${line}` : ''}`,
    });
  }

  /** `how` it ended: a status, or what Chromium calls the problem. */
  failed({ method, url, type, how }: { method: string; url: string; type: string; how: string }, page: string) {
    const at = URL.parse(url);
    const own = at && at.origin === URL.parse(page)?.origin;
    this.add({
      kind: 'request', title: quotedText(`${method} ${own ? at.pathname : `${at?.host ?? ''}${at?.pathname ?? url}`}`, pageErrorLimits.title), where: how,
      text: `${method} ${requestAddress(url)} (${type}): ${how}`,
    });
  }

  /** Vite names the files it has put in place of the old ones. What went wrong in those is over, or is said again. */
  replaced(message: string) {
    const files = /^\[vite\] (?:css )?hot updated: (.+)$/.exec(message)?.[1]!.split(' via ') ?? [];
    const refused = this.refused.get(files[0] ?? '');
    if (refused) return void this.refused.set(files[0]!, refused - 1);
    for (const [key, { text }] of this.found) {
      if (files.some((file) => text.split(file).slice(1).some((after) => !/^[\w-]/.test(after)))) this.found.delete(key);
    }
  }

  private add(error: Omit<PageError, 'times'>) {
    const key = `${error.kind} ${error.text}`;
    const before = this.found.get(key);
    if (!before && this.found.size >= pageErrorLimits.count) this.found.delete(this.found.keys().next().value!);
    this.found.set(key, { ...error, times: (before?.times ?? 0) + 1 });
  }
}
