import { useRef, useState } from 'react';
import { sidebarLayout } from '../config/constants';
import { clampWidth } from './sidebar-layout';
import type { SidebarRange, SidebarSide } from './sidebar-layout';

interface Drag {
  pointerId: number;
  startX: number;
  startWidth: number;
  width?: number;
}

/** A focusable divider that moves horizontally and reports the sidebar width in pixels. */
export function SidebarResizeHandle({ side, paneId, range, onResize, onResizeCommit }: {
  side: SidebarSide;
  paneId: string;
  range: SidebarRange;
  onResize: (width: number) => void;
  onResizeCommit?: (width: number) => void;
}) {
  const drag = useRef<Drag | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const direction = side === 'left' ? 1 : -1;

  function finish(pointerId: number) {
    const completed = drag.current;
    if (completed?.pointerId !== pointerId) return;
    drag.current = undefined;
    setDragging(false);
    if (completed.width !== undefined) onResizeCommit?.(completed.width);
  }

  return <div className="sidebar-resize" data-side={side} data-dragging={dragging}
    role="separator" tabIndex={0} aria-orientation="vertical" aria-label={'Resize ' + side + ' sidebar'}
    aria-controls={paneId} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={range.width}
    aria-valuetext={range.width + ' pixels'}
    onPointerDown={(event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: range.width };
      setDragging(true);
    }}
    onPointerMove={(event) => {
      const start = drag.current;
      if (start?.pointerId !== event.pointerId) return;
      const width = clampWidth(start.startWidth + direction * (event.clientX - start.startX), range.min, range.max);
      if (width === (start.width ?? start.startWidth)) return;
      start.width = width;
      onResize(width);
    }}
    onPointerUp={(event) => finish(event.pointerId)}
    onPointerCancel={(event) => finish(event.pointerId)}
    onLostPointerCapture={(event) => finish(event.pointerId)}
    onKeyDown={(event) => {
      let width: number;
      switch (event.key) {
        case 'ArrowLeft': width = range.width - direction * sidebarLayout.keyboardStep; break;
        case 'ArrowRight': width = range.width + direction * sidebarLayout.keyboardStep; break;
        case 'Home': width = range.min; break;
        case 'End': width = range.max; break;
        default: return;
      }
      event.preventDefault();
      width = clampWidth(width, range.min, range.max);
      if (width === range.width) return;
      onResize(width);
      onResizeCommit?.(width);
    }} />;
}
