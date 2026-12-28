import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type { WorkspaceBrowserTab } from '@yokai/workbench-contract';
import { pageClient } from '../../../../platform/client';

const frame = () => new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });

/** Menus, tooltips and dialogs, whether in the browser's top layer or not, and the sidebar while it is only passing by. */
const onTop = ':popover-open:not(.scroll-layer), dialog[open], [role="dialog"], [role="alertdialog"], [role="tooltip"], [role="menu"], [role="listbox"][data-open], .context-sidebar[data-peek]';

/** Whether anything the workbench draws on top, such as a menu or a dialog, is over an area. */
function covered(area: DOMRect) {
  const over = (element: Element): boolean => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const meets = Math.min(right, area.right) - Math.max(left, area.left) > 2 && Math.min(bottom, area.bottom) - Math.max(top, area.top) > 2;
    if (meets && getComputedStyle(element).pointerEvents !== 'none' && element.checkVisibility()) return true;
    // A wrapper may have no size of its own, or let the pointer through to what it holds.
    return [...element.children].some(over);
  };
  return [...document.querySelectorAll(onTop)].some(over);
}

/**
 * Keeps a page's view over an element. The view is drawn above the whole workbench, so while something has to be over
 * it, or the pane is moving, a picture of the page takes its place. Returns that picture.
 */
export function usePlacement(sessionId: string, slot: WorkspaceBrowserTab, area: RefObject<HTMLElement | null>, shown: boolean) {
  const [still, setStill] = useState<string>();
  useEffect(() => {
    const element = area.current;
    const client = pageClient;
    if (!shown || !element || !client) return;
    const target = { sessionId, slot };
    const pane = element.closest<HTMLElement>('#home-utility');
    let placed = '';
    let live = false;
    let swapping = false;
    let ended = false;
    let next = 0;
    const place = (bounds?: DOMRect) => client.call('placePage', { ...target,
      ...(bounds && { bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } }) }).catch(() => null);

    const blocked = (box: DOMRect) => Boolean(pane?.inert) || Boolean(pane?.getAnimations().some(({ playState }) => playState === 'running')) || covered(box);

    async function hide() {
      swapping = true;
      const picture = await client!.call('capturePage', target).catch(() => undefined);
      if (!ended && blocked(element!.getBoundingClientRect())) {
        setStill(picture);
        // The picture has to be on screen before the view goes, or the pane would blink.
        await frame();
        await frame();
        if (!ended) await place();
        live = false;
        placed = '';
      }
      swapping = false;
    }
    async function show(box: DOMRect) {
      swapping = true;
      await place(box);
      await frame();
      live = true;
      placed = JSON.stringify(box);
      swapping = false;
      if (!ended) setStill(undefined);
    }
    function look() {
      next = 0;
      if (ended) return;
      const box = element!.getBoundingClientRect();
      const wait = box.width < 1 || box.height < 1 || blocked(box);
      if (!swapping) {
        if (wait && live) void hide();
        else if (!wait && !live) void show(box);
        else if (!wait && JSON.stringify(box) !== placed) { placed = JSON.stringify(box); void place(box); }
      }
      // Nothing says when a menu has gone or the pane has stopped, so it is looked at until then.
      if (wait || swapping) schedule();
    }
    function schedule() { next ||= requestAnimationFrame(look); }

    const size = new ResizeObserver(schedule);
    size.observe(element);
    const change = new MutationObserver(schedule);
    change.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-open', 'open', 'popover', 'data-peek', 'inert'] });
    document.addEventListener('toggle', schedule, true);
    window.addEventListener('resize', schedule);
    pane?.addEventListener('transitionrun', schedule);
    pane?.addEventListener('animationstart', schedule);
    schedule();
    return () => {
      ended = true;
      cancelAnimationFrame(next);
      size.disconnect();
      change.disconnect();
      document.removeEventListener('toggle', schedule, true);
      window.removeEventListener('resize', schedule);
      pane?.removeEventListener('transitionrun', schedule);
      pane?.removeEventListener('animationstart', schedule);
      setStill(undefined);
      void place();
    };
  }, [area, sessionId, slot, shown]);
  return still;
}
