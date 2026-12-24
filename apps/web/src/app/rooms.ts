import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { reducedMotion } from './motion';

/** The three screens a phone has side by side: the left sidebar, the page and the right pane. */
const rooms = ['left', 'page', 'right'] as const;
export type Room = typeof rooms[number];
/** Without a scroll for this long, the swipe is over. */
const settleMs = 120;

/**
 * Keeps the strip of rooms and `room` together: a change of `room` slides the strip, and a swipe that ends on another room
 * asks for it with `go`. `peeking` is true once some of the right room shows, so that it can be filled in time. Without a
 * `room` there is no strip.
 */
export function useRooms(strip: RefObject<HTMLElement | null>, room: Room | undefined, go: (room: Room) => void) {
  const shown = useRef<Room>(undefined);
  /** The strip is sliding to `shown` by itself, so where it is now is no one's choice. */
  const sliding = useRef(false);
  const latest = useRef(go);
  useLayoutEffect(() => { latest.current = go; });
  const [peeking, setPeeking] = useState(false);

  useLayoutEffect(() => {
    const box = strip.current;
    const first = shown.current === undefined;
    shown.current = room;
    if (!box || !room) return;
    const left = rooms.indexOf(room) * box.clientWidth;
    sliding.current = Math.abs(box.scrollLeft - left) > 1;
    box.scrollTo({ left, behavior: first || reducedMotion() ? 'instant' : 'smooth' });
    // The room that was left is inert, so focus would be nowhere.
    if (!first && document.activeElement === document.body) {
      box.querySelector<HTMLElement>(`[data-room="${room}"]`)?.focus({ preventScroll: true });
    }
  }, [strip, room]);

  const active = room !== undefined;
  useEffect(() => {
    const box = strip.current;
    if (!box || !active) return;
    let timer = 0;
    function settle() {
      const at = box!.scrollLeft / box!.clientWidth;
      const next = rooms[Math.round(at)];
      // Held between two rooms, it scrolls again when let go.
      if (!next || Math.abs(at - Math.round(at)) > 0.02) return;
      if (next === shown.current) sliding.current = false;
      else if (sliding.current) {
        // Stopped on its way, by something other than a finger: it goes on.
        box!.scrollTo({ left: rooms.indexOf(shown.current!) * box!.clientWidth, behavior: reducedMotion() ? 'instant' : 'smooth' });
        return;
      }
      setPeeking(next === 'right');
      if (next !== shown.current) latest.current(next);
    }
    function scroll(event: Event) {
      if (event.target !== box) return;
      if (box!.scrollLeft > box!.clientWidth * 1.02) setPeeking(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, settleMs);
    }
    const take = () => { sliding.current = false; };
    const taking = ['touchstart', 'pointerdown', 'wheel'] as const;
    box.addEventListener('scroll', scroll, { passive: true });
    for (const type of taking) box.addEventListener(type, take, { passive: true });
    return () => {
      window.clearTimeout(timer);
      box.removeEventListener('scroll', scroll);
      for (const type of taking) box.removeEventListener(type, take);
    };
  }, [strip, active]);

  return peeking;
}
