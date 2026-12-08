import { useLayoutEffect, useRef, useState } from 'react';
import { sidebarLayout } from '../config/constants';

export type SidebarSide = 'left' | 'right';

interface SidebarSizes {
  left?: number;
  right?: number;
}

export interface SidebarRange {
  width: number;
  min: number;
  max: number;
}

export function clampWidth(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function preferredWidth(side: SidebarSide, available: number, requested: number | undefined) {
  const bounds = sidebarLayout[side];
  return requested ?? clampWidth(available * bounds.defaultShare, bounds.min, bounds.defaultMax);
}

/** Respect the center minimum while keeping the requested widths available for larger windows. */
export function useSidebarLayout(leftOpen: boolean, rightOpen: boolean, widths: SidebarSizes) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(window.innerWidth);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    setAvailable(shell.clientWidth);
    const observer = new ResizeObserver(() => setAvailable(shell.clientWidth));
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);

  const leftDocked = available >= sidebarLayout.dockLeftAt;
  const rightDocked = available >= sidebarLayout.dockRightAt;
  const showRightColumn = rightDocked && rightOpen;
  const { left, right, workspaceMin } = sidebarLayout;
  const leftSpace = available - workspaceMin - (showRightColumn ? right.min : 0);
  const leftWidth = leftOpen
    ? clampWidth(preferredWidth('left', available, widths.left), left.min, Math.min(left.max, leftSpace))
    : sidebarLayout.collapsedLeft;
  const rightMax = Math.min(right.max, available - workspaceMin - leftWidth);
  const rightWidth = showRightColumn
    ? clampWidth(preferredWidth('right', available, widths.right), right.min, rightMax)
    : 0;

  return {
    shellRef, leftDocked, rightDocked,
    left: { width: leftWidth, min: left.min, max: Math.min(left.max, available - workspaceMin - rightWidth) },
    right: { width: rightWidth, min: right.min, max: rightMax },
  };
}
