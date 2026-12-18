import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, RefObject } from 'react';
import { reducedMotion } from '../../../app/motion';

/** Within this of the end, the reader still counts as being there. */
const nearPx = 64;
/** Time constant of the glide towards the end. */
const glideMs = 120;
// Keep only reading positions, never the messages or DOM nodes.
const positions = new Map<string, number>();

/**
 * Keeps a scrolling log at its end as its content grows, gliding rather than jumping a line at a time, until the reader
 * scrolls up. The log's first child is its content.
 */
export function useFollowEnd(log: RefObject<HTMLDivElement | null>, sessionId: string) {
  const following = useRef(true);
  const lastTop = useRef(0);
  const frame = useRef(0);
  const [away, setAway] = useState(false);

  const glide = useCallback(() => {
    if (frame.current || !following.current) return;
    let last = performance.now();
    const step = (now: number) => {
      frame.current = 0;
      const element = log.current;
      if (!element || !following.current) return;
      const end = element.scrollHeight - element.clientHeight;
      if (end - element.scrollTop < 1) return;
      if (document.hidden || reducedMotion()) {
        element.scrollTop = end;
        return;
      }
      // Further than a screen away, only the last screen is worth watching.
      if (end - element.scrollTop > element.clientHeight) element.scrollTop = end - element.clientHeight;
      const gap = end - element.scrollTop;
      element.scrollTop += Math.max(gap * (1 - Math.exp(-Math.max(now - last, 0) / glideMs)), Math.min(gap, 1));
      last = now;
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [log]);

  const follow = useCallback((value: boolean) => {
    following.current = value;
    setAway(!value);
    if (value) glide();
  }, [glide]);

  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    const saved = positions.get(sessionId);
    following.current = saved === undefined;
    setAway(!following.current);
    element.scrollTop = saved ?? element.scrollHeight;
    lastTop.current = element.scrollTop;
    return () => {
      positions.delete(sessionId);
      if (!following.current) positions.set(sessionId, element.scrollTop);
      if (positions.size > 100) positions.delete(positions.keys().next().value!);
    };
  }, [log, sessionId]);

  useEffect(() => {
    const element = log.current;
    if (!element?.firstElementChild) return;
    const observer = new ResizeObserver(glide);
    observer.observe(element);
    observer.observe(element.firstElementChild);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [log, glide]);

  const onScroll = useCallback(() => {
    const element = log.current;
    if (!element) return;
    const top = element.scrollTop;
    const distance = element.scrollHeight - element.clientHeight - top;
    // Only the reader moves the view up, so any such move lets go of the end.
    if (top < lastTop.current && distance >= 1) follow(false);
    else if (distance < nearPx && top >= lastTop.current) follow(true);
    lastTop.current = top;
  }, [log, follow]);

  /** Opening or closing a row keeps it where it was clicked instead of following what it adds. */
  const onClickCapture = useCallback((event: MouseEvent) => {
    if (!(event.target as Element).closest('[aria-expanded]')) return;
    following.current = false;
    requestAnimationFrame(() => {
      const element = log.current;
      if (element) follow(element.scrollHeight - element.clientHeight - element.scrollTop < nearPx);
    });
  }, [log, follow]);

  return { away, follow, onScroll, onClickCapture };
}
