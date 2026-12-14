import { Resizable, ResizableHandle, ResizablePanel } from '@yokai/ui';
import type { PointerEvent } from 'react';
import { sidebarLayout } from '../config/constants';
import type { SidebarRange, SidebarSide } from './sidebar-layout';

/**
 * A UI SDK splitter laid over the workbench grid. The grid keeps its own columns, so panes never
 * remount when the window narrows; these two panels are empty and only mirror a sidebar's width.
 * The right-hand group reads right to left, which makes its first panel the right sidebar.
 */
export function SidebarResizeHandle({ side, range, available, onResize, onResizeCommit, keep, full, onFullChange, onDragStart }: {
  side: SidebarSide;
  range: SidebarRange;
  /** The width of the whole workbench, which the splitter covers. */
  available: number;
  onResize: (width: number) => void;
  onResizeCommit?: (width: number) => void;
  /** Lets the sidebar fill the workbench: the width that otherwise stays beside it. */
  keep?: number;
  full?: boolean;
  onFullChange?: (full: boolean) => void;
  /** Takes pointer drags over from the splitter, which keeps the keyboard. */
  onDragStart?: (event: PointerEvent) => void;
}) {
  const share = range.width / available * 100;
  // Without a maximum on the near panel a drag can pass the widest width that can be saved.
  const pixels = (percent: number | undefined) => Math.min(range.max, Math.round((percent ?? share) * available / 100));

  return <Resizable className="sidebar-splitter" dir={side === 'right' ? 'rtl' : 'ltr'}
    layout={full ? [100, 0] : [share, 100 - share]} step={sidebarLayout.keyboardStep / available * 100}
    onLayoutChange={(layout, details) => {
      // A window resize reports its own fitted size. The requested width is kept for larger windows.
      if (details.reason === 'resize') return;
      const filled = layout[1] === 0;
      onFullChange?.(filled);
      // Filling the window, and Enter coming back from it, both leave the chosen width alone.
      if (!filled && details.reason !== 'collapse') onResize(pixels(layout[0]));
    }}
    onLayoutCommit={(layout, details) => {
      if (layout[1] !== 0 && (details.reason === 'drag' || details.reason === 'step-key')) onResizeCommit?.(pixels(layout[0]));
    }}>
    {/* With nothing to collapse, the near panel's maximum holds the width; otherwise the far panel's minimum does. */}
    <ResizablePanel minSize={`${range.min}px`} maxSize={keep === undefined ? `${range.max}px` : undefined} />
    <ResizableHandle className="sidebar-resize" aria-label={'Resize ' + side + ' sidebar'}
      aria-valuetext={range.width + ' pixels'}
      // A pointer drag keeps the handle focused for the arrow keys without drawing the keyboard ring.
      onPointerDown={(event) => {
        event.currentTarget.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
        if (!onDragStart) return;
        // The splitter leaves a prevented press alone.
        event.preventDefault();
        onDragStart(event);
      }} />
    <ResizablePanel collapsible={keep !== undefined} minSize={keep === undefined ? undefined : `${keep}px`} />
  </Resizable>;
}
