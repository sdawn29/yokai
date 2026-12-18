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

/** Keep the editable surface at its natural size so the caret tracks typing immediately. */
export function useComposerMotion(input: Container) {
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    let height = field.offsetHeight;
    const observer = new ResizeObserver(() => {
      const next = field.offsetHeight;
      if (height && next && next !== height && field.matches(':focus-within')) {
        animateChange(field, [{ marginBlockStart: (height - next) + 'px' }, { marginBlockStart: '0px' }], 120);
      }
      height = next;
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [input]);
}
