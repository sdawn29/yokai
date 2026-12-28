import { useLayoutEffect, useRef, useState } from 'react';
import { macWindowChrome } from '@yokai/workbench-contract';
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
export function useSidebarLayout(leftOpen: boolean, rightOpen: boolean, widths: SidebarSizes, nativeTrafficLights: boolean) {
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

  const { left, right, workspaceMin } = sidebarLayout;
  const minLeft = Math.max(left.min, nativeTrafficLights ? macWindowChrome.minimumSidebarWidth : 0);
  const leftDocked = available >= minLeft + workspaceMin;
  const rightDocked = available >= sidebarLayout.dockRightAt;
  const showRightColumn = rightDocked && rightOpen;
  const leftSpace = available - workspaceMin - (showRightColumn ? right.min : 0);
  const preferredLeft = widths.left ?? preferredWidth('left', available, undefined);
  const leftWidth = leftOpen && leftDocked
    ? clampWidth(preferredLeft, minLeft, Math.min(left.max, leftSpace))
    : 0;
  const rightMax = Math.min(right.max, available - workspaceMin - leftWidth);
  const openRightWidth = clampWidth(preferredWidth('right', available, widths.right), right.min, rightMax);
  const rightWidth = showRightColumn ? openRightWidth : 0;

  return {
    shellRef, available, leftDocked, rightDocked,
    left: { width: leftWidth, min: minLeft, max: Math.min(left.max, available - workspaceMin - rightWidth) },
    right: { width: rightWidth, min: right.min, max: rightMax },
    /** What the right pane takes when it is open, for sliding it in and out. */
    openRightWidth,
  };
}
