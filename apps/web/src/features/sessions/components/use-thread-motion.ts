import { useLayoutEffect, useRef } from 'react';
import { reducedMotion } from '../../../app/motion';
import { animateChange } from '../../../app/workbench-motion';

interface Row {
  top: number;
  label: string;
}

/** Longer than a project takes to fold. */
const foldMs = 220;

function readRows(root: HTMLElement) {
  const origin = root.getBoundingClientRect().top - root.scrollTop;
  return new Map([...root.querySelectorAll<HTMLElement>('[data-thread]')].map((row): [string, Row] =>
    [row.dataset.thread!, { top: row.getBoundingClientRect().top - origin, label: row.querySelector('[data-title]')?.textContent ?? '' }]));
}

/** Nothing moves while `order` is undefined, or on the change back from it. Positions are relative to the scroll content, so scrolling cannot look like a reorder.
 * `folds` names what is open: a fold moves the rows itself, so they are only read again once it has settled. */
export function useThreadMotion(order: string | undefined, folds: string) {
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<Map<string, Row>>(undefined);
  const fold = useRef({ folds, until: 0 });
  useLayoutEffect(() => {
    const root = list.current;
    if (!root || order === undefined || reducedMotion() || !root.clientHeight) {
      previous.current = undefined;
      return undefined;
    }
    if (fold.current.folds !== folds) fold.current = { folds, until: performance.now() + foldMs };
    const wait = fold.current.until - performance.now();
    if (wait > 0) {
      previous.current = undefined;
      const timer = window.setTimeout(() => { previous.current = readRows(root); }, wait);
      return () => window.clearTimeout(timer);
    }
    const rows = [...root.querySelectorAll<HTMLElement>('[data-thread]')];
    const before = previous.current;
    const after = readRows(root);
    previous.current = after;
    if (!before) return undefined;
    for (const row of rows) {
      const id = row.dataset.thread!;
      const old = before.get(id);
      const top = after.get(id)!.top;
      if (row.matches(':focus-within') || top < root.scrollTop - 32 || top > root.scrollTop + root.clientHeight) continue;
      if (!old) animateChange(row, [{ opacity: 0, translate: '0 5px' }, {}], 180);
      else if (old.top !== top) {
        const offset = Math.max(-root.clientHeight, Math.min(root.clientHeight, old.top - top));
        animateChange(row, [{ translate: '0 ' + offset + 'px' }, {}], 220);
      }
    }
    // A noninteractive text copy can fade after React has removed the real link.
    for (const [id, row] of before) {
      if (after.has(id) || row.top < root.scrollTop || row.top > root.scrollTop + root.clientHeight) continue;
      const exit = document.createElement('span');
      exit.className = 'thread-exit';
      exit.ariaHidden = 'true';
      exit.style.top = row.top + 'px';
      exit.textContent = row.label;
      root.append(exit);
      const fade = animateChange(exit, [{ opacity: 0.8 }, { opacity: 0 }], 120);
      if (fade) void fade.finished.then(() => exit.remove(), () => exit.remove());
      else exit.remove();
    }
    return undefined;
  }, [order, folds]);
  return list;
}
