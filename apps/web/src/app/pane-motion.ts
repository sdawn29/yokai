import { flushSync } from 'react-dom';
import { reducedMotion } from './motion';

/** A decelerating curve, as a drawer settles. */
const curve = 'cubic-bezier(0.32, 0.72, 0, 1)';

/**
 * Moves the pane's left edge from one place to another, then leaves the layout to `apply`. The pane
 * is clipped rather than resized, so its content is laid out once and never per frame.
 */
export async function slidePane(shell: HTMLElement, from: number, to: number, apply: () => void) {
  const pane = shell.querySelector<HTMLElement>('#home-utility');
  if (!pane || Math.abs(from - to) < 1) return apply();
  const fade = () => pane.firstElementChild?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  if (reducedMotion()) {
    flushSync(apply);
    fade();
    return;
  }
  // Clipping takes the pane's own rule with it, so a line travels at the edge in its place.
  const line = shell.appendChild(Object.assign(document.createElement('div'), { className: 'pane-edge' }));
  const travel = (start: number, end: number, duration: number, fill: FillMode) => {
    const options = { duration, easing: curve, fill };
    line.animate([{ transform: `translateX(${start}px)` }, { transform: `translateX(${end}px)` }], options);
    return pane.animate([{ clipPath: `inset(0 0 0 ${Math.max(0, start - end)}px)` }, { clipPath: `inset(0 0 0 ${Math.max(0, end - start)}px)` }], options);
  };
  if (to < from) {
    // Growing: lay the pane out at its new size first, then uncover it.
    flushSync(apply);
    fade();
    await travel(from, to, 240, 'none').finished.catch(() => undefined);
  } else {
    // Shrinking: cover the wide pane first, then lay it out small.
    const covering = travel(from, to, 200, 'forwards');
    await covering.finished.catch(() => undefined);
    flushSync(apply);
    covering.cancel();
    fade();
  }
  line.remove();
}
