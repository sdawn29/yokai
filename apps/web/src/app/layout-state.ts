import { create } from 'zustand';
import type { SidebarSide } from './sidebar-layout';

interface LayoutState {
  leftOpen: boolean;
  homeRightOpen: boolean;
  sidebarWidths: Partial<Record<SidebarSide, number>>;
  utilityTab: 'browser' | 'files';
  utilityFile: 'readme' | 'manifest';
  commandOpen: boolean;
  openViews: string[];
  setLeftOpen(open: boolean): void;
  setHomeRightOpen(open: boolean): void;
  setSidebarWidth(side: SidebarSide, width: number): void;
  resetSidebarWidths(): void;
  setUtilityTab(tab: LayoutState['utilityTab']): void;
  setUtilityFile(file: LayoutState['utilityFile']): void;
  setCommandOpen(open: boolean): void;
  openView(id: string): void;
  closeView(id: string): void;
}

export const useLayout = create<LayoutState>()((set) => ({
  leftOpen: true,
  homeRightOpen: true,
  sidebarWidths: {},
  utilityTab: 'browser',
  utilityFile: 'readme',
  commandOpen: false,
  openViews: [],
  setLeftOpen: (leftOpen) => set({ leftOpen }),
  setHomeRightOpen: (homeRightOpen) => set({ homeRightOpen }),
  setSidebarWidth: (side, width) => set(({ sidebarWidths }) =>
    sidebarWidths[side] === width ? {} : { sidebarWidths: { ...sidebarWidths, [side]: width } }),
  resetSidebarWidths: () => set({ sidebarWidths: {} }),
  setUtilityTab: (utilityTab) => set({ utilityTab }),
  setUtilityFile: (utilityFile) => set({ utilityFile }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  openView: (id) => set(({ openViews }) => openViews.includes(id) ? {} : { openViews: [...openViews, id] }),
  closeView: (id) => set(({ openViews }) => ({ openViews: openViews.filter((view) => view !== id) })),
}));
