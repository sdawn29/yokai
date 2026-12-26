import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { reducedMotion } from './motion';

type Container = RefObject<HTMLElement | null>;

/** Replace an interrupted effect on this surface without cancelling SDK transitions. */
export function animateChange(element: HTMLElement, frames: Keyframe[], duration = 160) {
  element.getAnimations().find((effect) => effect.id === 'workbench-change')?.cancel();
  if (reducedMotion()) return;
  return element.animate(frames, {
    id: 'workbench-change', duration, easing: getComputedStyle(element).getPropertyValue('--ease-out').trim() || 'ease-out',
  });
}

export function emphasize(element: HTMLElement) {
  animateChange(element, [{ backgroundColor: 'var(--color-edge)' }, {}], 600);
}

/** Move only the highlight. Row text, hit targets and keyboard focus stay put. */
export function useSelectionMotion(container: Container, selection: string | number | null | undefined) {
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const before = previous.current;
    const row = container.current?.querySelector<HTMLElement>('[data-slot="tree-label"][data-selected], [aria-current="true"]') ?? null;
    previous.current = row;
    if (!row || !before?.isConnected || row === before || reducedMotion() || row.matches(':focus-visible') || row.parentElement?.matches(':focus-visible')) return;
    const delta = before.getBoundingClientRect().top - row.getBoundingClientRect().top;
    if (Math.abs(delta) > (container.current?.clientHeight ?? 0)) return;
    row.style.setProperty('--selection-offset', delta + 'px');
    row.classList.add('moving-selection');
    const clear = () => row.classList.remove('moving-selection');
    row.addEventListener('animationend', clear, { once: true });
    return () => {
      row.removeEventListener('animationend', clear);
      clear();
    };
  }, [container, selection]);
}

/** Lets the composer's box grow and shrink into what it holds next, however often it renders on the way. */
export function useGrowth(container: Container, box: string) {
  const last = useRef(0);
  const running = useRef<{ element: HTMLElement; effect: Animation; target: number } | undefined>(undefined);
  useLayoutEffect(() => {
    const element = container.current?.querySelector<HTMLElement>(box);
    if (!element) return;
    const current = running.current?.effect.playState === 'running' ? running.current : undefined;
    const before = current ? current.element.isConnected && current.element.offsetHeight || last.current : last.current;
    const at = current?.effect.currentTime ?? 0;
    // Its natural height, which a running effect hides.
    current?.effect.cancel();
    const target = element.offsetHeight;
    last.current = target;
    running.current = undefined;
    if (current?.element === element && Math.abs(current.target - target) < 1) {
      current.effect.play();
      current.effect.currentTime = at;
      running.current = current;
      return;
    }
    if (!before || Math.abs(before - target) < 8 || reducedMotion()) return;
    const effect = element.animate([{ height: before + 'px', overflow: 'hidden' }, { height: target + 'px', overflow: 'hidden' }],
      { duration: 220, easing: getComputedStyle(element).getPropertyValue('--ease-out').trim() || 'ease-out' });
    running.current = { element, effect, target };
  });
}
