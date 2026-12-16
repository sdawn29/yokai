import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import type { AgentProvider, WorkspacePaneTab } from '@yokai/workbench-contract';
import { agentProvider, agentSessionId, projectId, workspacePaneTabs } from '@yokai/workbench-contract';
import { layoutStorageKey, sidebarLayout } from '../config/constants';
import type { SidebarSide } from './sidebar-layout';

interface LayoutState {
  leftOpen: boolean;
  homeRightOpen: boolean;
  /** The Summary card beside a thread. */
  summaryOpen: boolean;
  sidebarWidths: Partial<Record<SidebarSide, number>>;
  utilityTab: WorkspacePaneTab;
  utilityFile: 'readme' | 'manifest';
  /** The tabs open beside a draft, a project overview or a sample. Threads save their own. */
  utilityTabs: WorkspacePaneTab[];
  diffView: 'unified' | 'split';
  commandOpen: boolean;
  openViews: string[];
  /** The thread open most recently, reopened on the next launch. */
  lastThread?: string;
  setLastThread(id: string): void;
  /** What the last thread started with, offered again when Settings says "Last used". */
  lastAgent?: AgentProvider;
  lastProject?: string;
  setLastStart(agent: AgentProvider, project?: string): void;
  setLeftOpen(open: boolean): void;
  setHomeRightOpen(open: boolean): void;
  setSummaryOpen(open: boolean): void;
  setSidebarWidth(side: SidebarSide, width: number): void;
  resetSidebarWidths(): void;
  setUtilityTab(tab: LayoutState['utilityTab']): void;
  setUtilityFile(file: LayoutState['utilityFile']): void;
  setUtilityTabs(tabs: LayoutState['utilityTabs']): void;
  setDiffView(view: LayoutState['diffView']): void;
  setCommandOpen(open: boolean): void;
  openView(id: string): void;
  closeView(id: string): void;
}

const savedLayout = z.object({
  leftOpen: z.boolean(),
  homeRightOpen: z.boolean(),
  summaryOpen: z.boolean().optional().catch(undefined),
  utilityTab: z.enum(workspacePaneTabs).optional(),
  sidebarWidths: z.object({
    left: z.number().min(sidebarLayout.left.min).max(sidebarLayout.left.max).optional(),
    right: z.number().min(sidebarLayout.right.min).max(sidebarLayout.right.max).optional(),
  }),
  diffView: z.enum(['unified', 'split']).catch('unified').optional(),
  lastThread: agentSessionId.optional().catch(undefined),
  lastAgent: agentProvider.optional().catch(undefined),
  lastProject: projectId.optional().catch(undefined),
});

export const useLayout = create<LayoutState>()(persist((set) => ({
  leftOpen: true,
  homeRightOpen: true,
  summaryOpen: false,
  sidebarWidths: {},
  utilityTab: 'browser',
  utilityFile: 'readme',
  utilityTabs: [],
  diffView: 'unified',
  commandOpen: false,
  openViews: [],
  setLastThread: (lastThread) => set({ lastThread }),
  setLastStart: (lastAgent, lastProject) => set({ lastAgent, lastProject }),
  setLeftOpen: (leftOpen) => set({ leftOpen }),
  setHomeRightOpen: (homeRightOpen) => set({ homeRightOpen }),
  setSummaryOpen: (summaryOpen) => set({ summaryOpen }),
  setSidebarWidth: (side, width) => set(({ sidebarWidths }) =>
    sidebarWidths[side] === width ? {} : { sidebarWidths: { ...sidebarWidths, [side]: width } }),
  resetSidebarWidths: () => set({ sidebarWidths: {} }),
  setUtilityTab: (utilityTab) => set({ utilityTab }),
  setUtilityFile: (utilityFile) => set({ utilityFile }),
  setUtilityTabs: (utilityTabs) => set({ utilityTabs }),
  setDiffView: (diffView) => set({ diffView }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  openView: (id) => set(({ openViews }) => openViews.includes(id) ? {} : { openViews: [...openViews, id] }),
  closeView: (id) => set(({ openViews }) => ({ openViews: openViews.filter((view) => view !== id) })),
}), {
  name: layoutStorageKey,
  partialize: ({ leftOpen, homeRightOpen, summaryOpen, sidebarWidths, diffView, utilityTab, lastThread, lastAgent, lastProject }) =>
    ({ leftOpen, homeRightOpen, summaryOpen, sidebarWidths, diffView, utilityTab, lastThread, lastAgent, lastProject }),
  merge: (stored, current) => {
    const parsed = savedLayout.safeParse(stored);
    return parsed.success ? { ...current, ...parsed.data, summaryOpen: parsed.data.summaryOpen ?? current.summaryOpen } : current;
  },
}));
