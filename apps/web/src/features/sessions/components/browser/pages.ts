import { create } from 'zustand';
import { isLocalAddress } from '@yokai/workbench-contract';
import type { BrowserPage, WorkspaceBrowserTab } from '@yokai/workbench-contract';
import { pageClient } from '../../../../platform/client';

const keyOf = (sessionId: string, slot: string) => `${sessionId}:${slot}`;

/** What each open page last said of itself. Electron main keeps the pages. */
export const usePages = create<{ pages: Record<string, BrowserPage> }>()(() => ({ pages: {} }));

export function setPage(sessionId: string, slot: string, page: BrowserPage | undefined) {
  usePages.setState(({ pages }) => {
    const id = keyOf(sessionId, slot);
    return { pages: page ? { ...pages, [id]: page } : Object.fromEntries(Object.entries(pages).filter(([key]) => key !== id)) };
  });
}

pageClient?.subscribe((event) => {
  if (event.kind === 'state') setPage(event.sessionId, event.slot, event.page);
  else if (event.kind === 'closed') setPage(event.sessionId, event.slot, undefined);
});

/** Names a thread's tabs before their pages load, which each does when it is first shown. */
export function readPages(sessionId: string) {
  pageClient?.call('listPages', { sessionId }).then((list) => {
    const { pages } = usePages.getState();
    for (const { slot, page } of list) if (!pages[keyOf(sessionId, slot)]) setPage(sessionId, slot, page);
  }, () => {});
}

export const usePage = (sessionId: string, slot: string) => usePages(({ pages }) => pages[keyOf(sessionId, slot)]);

/** A tab is named for its page. */
export function pageName(page: BrowserPage | undefined) {
  const title = page?.url ? page.title || (URL.parse(page.url)?.host ?? 'Page') : 'New page';
  return title.length > 24 ? `${title.slice(0, 23)}…` : title;
}

/** An address as it is read: this computer's own go without the scheme. */
export const shownAddress = (url: string) => isLocalAddress(url) ? url.replace(/^http:\/\//, '').replace(/\/$/, '') : url;

let wanted: WorkspaceBrowserTab | undefined;
/** Puts the keyboard in a page's address, now if it is on screen and otherwise once it is. */
export function focusAddress(slot: WorkspaceBrowserTab) {
  const input = document.querySelector<HTMLInputElement>(`[data-web-page="${slot}"] input`);
  input?.focus();
  wanted = input ? undefined : slot;
}
export function takeAddressFocus(slot: WorkspaceBrowserTab) {
  if (wanted !== slot) return false;
  wanted = undefined;
  return true;
}
