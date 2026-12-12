import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { agentSessionId } from '@yokai/workbench-contract';
import { layoutStorageKey, sidebarLayout } from '../config/constants';
import type { SidebarSide } from './sidebar-layout';

interface LayoutState {
  leftOpen: boolean;
  homeRightOpen: boolean;
  sidebarWidths: Partial<Record<SidebarSide, number>>;
  utilityTab: 'browser' | 'files';
  utilityFile: 'readme' | 'manifest';
  diffView: 'unified' | 'split';
  commandOpen: boolean;
  openViews: string[];
  /** The thread open most recently, reopened on the next launch. */
  lastThread?: string;
  setLastThread(id: string): void;
  setLeftOpen(open: boolean): void;
  setHomeRightOpen(open: boolean): void;
  setSidebarWidth(side: SidebarSide, width: number): void;
  resetSidebarWidths(): void;
  setUtilityTab(tab: LayoutState['utilityTab']): void;
  setUtilityFile(file: LayoutState['utilityFile']): void;
  setDiffView(view: LayoutState['diffView']): void;
  setCommandOpen(open: boolean): void;
  openView(id: string): void;
  closeView(id: string): void;
}

const savedLayout = z.object({
  leftOpen: z.boolean(),
  homeRightOpen: z.boolean(),
  utilityTab: z.enum(['browser', 'files']).optional(),
  sidebarWidths: z.object({
    left: z.number().min(sidebarLayout.left.min).max(sidebarLayout.left.max).optional(),
    right: z.number().min(sidebarLayout.right.min).max(sidebarLayout.right.max).optional(),
  }),
  diffView: z.enum(['unified', 'split']).catch('unified').optional(),
  lastThread: agentSessionId.optional().catch(undefined),
});

export const useLayout = create<LayoutState>()(persist((set) => ({
  leftOpen: true,
  homeRightOpen: true,
  sidebarWidths: {},
  utilityTab: 'browser',
  utilityFile: 'readme',
  diffView: 'unified',
  commandOpen: false,
  openViews: [],
  setLastThread: (lastThread) => set({ lastThread }),
  setLeftOpen: (leftOpen) => set({ leftOpen }),
  setHomeRightOpen: (homeRightOpen) => set({ homeRightOpen }),
  setSidebarWidth: (side, width) => set(({ sidebarWidths }) =>
    sidebarWidths[side] === width ? {} : { sidebarWidths: { ...sidebarWidths, [side]: width } }),
  resetSidebarWidths: () => set({ sidebarWidths: {} }),
  setUtilityTab: (utilityTab) => set({ utilityTab }),
  setUtilityFile: (utilityFile) => set({ utilityFile }),
  setDiffView: (diffView) => set({ diffView }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  openView: (id) => set(({ openViews }) => openViews.includes(id) ? {} : { openViews: [...openViews, id] }),
  closeView: (id) => set(({ openViews }) => ({ openViews: openViews.filter((view) => view !== id) })),
}), {
  name: layoutStorageKey,
  partialize: ({ leftOpen, homeRightOpen, sidebarWidths, diffView, utilityTab, lastThread }) => ({ leftOpen, homeRightOpen, sidebarWidths, diffView, utilityTab, lastThread }),
  merge: (stored, current) => {
    const parsed = savedLayout.safeParse(stored);
    return parsed.success ? { ...current, ...parsed.data } : current;
  },
}));
