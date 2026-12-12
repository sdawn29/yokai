import { Resizable, ResizableHandle, ResizablePanel } from '@yokai/ui';
import { sidebarLayout } from '../config/constants';
import type { SidebarRange, SidebarSide } from './sidebar-layout';

/**
 * A UI SDK splitter laid over the workbench grid. The grid keeps its own columns, so panes never
 * remount when the window narrows; these two panels are empty and only mirror a sidebar's width.
 * The right-hand group reads right to left, which makes its first panel the right sidebar.
 */
export function SidebarResizeHandle({ side, range, available, onResize, onResizeCommit }: {
  side: SidebarSide;
  range: SidebarRange;
  /** The width of the whole workbench, which the splitter covers. */
  available: number;
  onResize: (width: number) => void;
  onResizeCommit?: (width: number) => void;
}) {
  const share = range.width / available * 100;
  const pixels = (percent: number | undefined) => Math.round((percent ?? share) * available / 100);

  return <Resizable className="sidebar-splitter" dir={side === 'right' ? 'rtl' : 'ltr'}
    layout={[share, 100 - share]} step={sidebarLayout.keyboardStep / available * 100}
    onLayoutChange={(layout, details) => {
      // A window resize reports its own fitted size. The requested width is kept for larger windows.
      if (details.reason === 'drag' || details.reason === 'step-key') onResize(pixels(layout[0]));
    }}
    onLayoutCommit={(layout, details) => {
      if (details.reason === 'drag' || details.reason === 'step-key') onResizeCommit?.(pixels(layout[0]));
    }}>
    <ResizablePanel minSize={`${range.min}px`} maxSize={`${range.max}px`} />
    <ResizableHandle className="sidebar-resize" aria-label={'Resize ' + side + ' sidebar'}
      aria-valuetext={range.width + ' pixels'}
      // A pointer drag keeps the handle focused for the arrow keys without drawing the keyboard ring.
      onPointerDown={(event) => event.currentTarget.focus({ preventScroll: true, focusVisible: false } as FocusOptions)} />
    <ResizablePanel />
  </Resizable>;
}
