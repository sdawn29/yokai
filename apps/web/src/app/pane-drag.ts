import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

export interface PaneDrag {
  /** Where the pane's left edge is held. */
  left: number;
  /** True while the pane lies over the workspace, past what it can dock at. */
  over: boolean;
  /** How much of the room beyond the widest docked width is covered, from 0 to 1. */
  cover: number;
  /** True when letting go here fills the window. */
  armed: boolean;
}

/**
 * Drags the right pane's divider. The pane follows the pointer the whole way, past its widest docked
 * width to the left sidebar; where it is let go decides whether it docks or fills.
 */
export function usePaneDrag({ shellRef, leftEdge, narrowest, widest, snapWithin, full, onPreview, onFill, onDock }: {
  shellRef: RefObject<HTMLElement | null>;
  leftEdge: number;
  narrowest: number;
  widest: number;
  snapWithin: number;
  full: boolean;
  /** A width the pane can dock at, shown while the drag lasts. */
  onPreview(width: number): void;
  /** Let go near the left sidebar. `from` is where the edge was. */
  onFill(from: number): void;
  onDock(from: number, width: number): void;
}) {
  const [drag, setDrag] = useState<PaneDrag>();
  const listening = useRef<AbortController>(undefined);
  useEffect(() => () => listening.current?.abort(), []);

  function start(event: ReactPointerEvent) {
    const shell = shellRef.current;
    const pane = shell?.querySelector<HTMLElement>('#home-utility');
    if (!shell || !pane || event.button !== 0) return;
    const bounds = shell.getBoundingClientRect();
    const grab = event.clientX - pane.getBoundingClientRect().left;
    const startWidth = pane.getBoundingClientRect().width;
    let left: number | undefined;
    listening.current?.abort();
    const controller = listening.current = new AbortController();
    const { signal } = controller;

    window.addEventListener('pointermove', (next) => {
      left = Math.min(bounds.width - narrowest, Math.max(leftEdge, next.clientX - bounds.left - grab));
      const width = bounds.width - left;
      const over = full || width > widest;
      if (!full) onPreview(Math.round(Math.min(widest, width)));
      setDrag({ left, over, armed: left - leftEdge < snapWithin,
        cover: Math.min(1, Math.max(0, (width - widest) / Math.max(1, bounds.width - leftEdge - widest))) });
    }, { signal });

    const finish = (cancelled: boolean) => {
      controller.abort();
      const at = left;
      // A press that never moved changes nothing.
      if (at === undefined) return;
      const done = () => setDrag(undefined);
      if (cancelled) {
        if (!full) onPreview(Math.round(startWidth));
        done();
      } else if (at - leftEdge < snapWithin) {
        // Filling leaves the chosen width alone, to come back to.
        if (!full) onPreview(Math.round(startWidth));
        onFill(at);
      } else {
        onDock(at, Math.round(Math.max(narrowest, Math.min(widest, bounds.width - at))));
      }
    };
    window.addEventListener('pointerup', () => finish(false), { signal });
    window.addEventListener('pointercancel', () => finish(true), { signal });
    // Escape gives the drag up. It is taken first, so full view does not also read it.
    window.addEventListener('keydown', (key) => {
      if (key.key !== 'Escape') return;
      key.preventDefault();
      finish(true);
    }, { signal, capture: true });
  }

  return { drag, start, end: () => setDrag(undefined) };
}
