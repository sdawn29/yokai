import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import type { AgentProvider, WorkspacePaneTab } from '@yokai/workbench-contract';
import { agentProvider, agentSessionId, projectId, workspacePaneTab } from '@yokai/workbench-contract';
import { layoutStorageKey, sidebarLayout } from '../config/constants';
import { onPhone } from '../platform/client';
import type { SidebarSide } from './sidebar-layout';

export const peekTriggers = ['edge', 'button', 'keys'] as const;
export type PeekTrigger = typeof peekTriggers[number];

interface LayoutState {
  leftOpen: boolean;
  homeRightOpen: boolean;
  /** The Summary card beside a thread. */
  summaryOpen: boolean;
  /** What fills the context, in the Summary card. Unset until chosen, so the card decides by its room. */
  breakdownOpen?: boolean;
  setBreakdownOpen(open: boolean): void;
  /** Usage in the Summary card. Unset until chosen, so it opens by itself near a limit. */
  usageOpen?: boolean;
  setUsageOpen(open?: boolean): void;
  sidebarWidths: Partial<Record<SidebarSide, number>>;
  utilityTab: WorkspacePaneTab;
  utilityFile: 'readme' | 'manifest';
  /** The tabs open beside a draft, a project overview or a sample. Threads save their own. */
  utilityTabs: WorkspacePaneTab[];
  diffView: 'unified' | 'split';
  /** Long lines fold in the Changes tab. */
  diffWrap: boolean;
  /** The Changes tab's file tree, in pixels. Unset until it is dragged. */
  diffTreeWidth?: number;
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
  sidebarSort: 'projects' | 'recent';
  /** What shows the hidden sidebar over the workspace. */
  peekTrigger: PeekTrigger;
  /** Notices about threads while the sidebar is hidden. */
  sidebarAlerts: boolean;
  doNotDisturb: boolean;
  setSidebarOptions(options: Partial<Pick<LayoutState, 'sidebarSort' | 'peekTrigger' | 'sidebarAlerts' | 'doNotDisturb'>>): void;
  setHomeRightOpen(open: boolean): void;
  setSummaryOpen(open: boolean): void;
  setSidebarWidth(side: SidebarSide, width: number): void;
  resetSidebarWidths(): void;
  setUtilityTab(tab: LayoutState['utilityTab']): void;
  setUtilityFile(file: LayoutState['utilityFile']): void;
  setUtilityTabs(tabs: LayoutState['utilityTabs']): void;
  setDiffView(view: LayoutState['diffView']): void;
  setDiffWrap(wrap: boolean): void;
  setDiffTreeWidth(width: number): void;
  setCommandOpen(open: boolean): void;
  openView(id: string): void;
  closeView(id: string): void;
}

const savedLayout = z.object({
  leftOpen: z.boolean(),
  homeRightOpen: z.boolean(),
  summaryOpen: z.boolean().optional().catch(undefined),
  utilityTab: workspacePaneTab.optional(),
  sidebarWidths: z.object({
    left: z.number().min(sidebarLayout.left.min).max(sidebarLayout.left.max).optional(),
    right: z.number().min(sidebarLayout.right.min).max(sidebarLayout.right.max).optional(),
  }),
  diffView: z.enum(['unified', 'split']).catch('unified').optional(),
  diffWrap: z.boolean().optional().catch(undefined),
  diffTreeWidth: z.number().positive().optional().catch(undefined),
  lastThread: agentSessionId.optional().catch(undefined),
  lastAgent: agentProvider.optional().catch(undefined),
  lastProject: projectId.optional().catch(undefined),
  sidebarSort: z.enum(['projects', 'recent']).optional().catch(undefined),
  peekTrigger: z.enum(peekTriggers).optional().catch(undefined),
  sidebarAlerts: z.boolean().optional().catch(undefined),
  doNotDisturb: z.boolean().optional().catch(undefined),
});

export const useLayout = create<LayoutState>()(persist((set) => ({
  leftOpen: !onPhone(),
  homeRightOpen: false,
  summaryOpen: false,
  sidebarWidths: {},
  sidebarSort: 'projects',
  peekTrigger: 'edge',
  sidebarAlerts: true,
  doNotDisturb: false,
  setSidebarOptions: (options) => set(options),
  utilityTab: 'browser',
  utilityFile: 'readme',
  utilityTabs: [],
  diffView: 'unified',
  diffWrap: true,
  commandOpen: false,
  openViews: [],
  setLastThread: (lastThread) => set({ lastThread }),
  setLastStart: (lastAgent, lastProject) => set({ lastAgent, lastProject }),
  setLeftOpen: (leftOpen) => set({ leftOpen }),
  setHomeRightOpen: (homeRightOpen) => set({ homeRightOpen }),
  setSummaryOpen: (summaryOpen) => set({ summaryOpen }),
  setBreakdownOpen: (breakdownOpen) => set({ breakdownOpen }),
  setUsageOpen: (usageOpen) => set({ usageOpen }),
  setSidebarWidth: (side, width) => set(({ sidebarWidths }) =>
    sidebarWidths[side] === width ? {} : { sidebarWidths: { ...sidebarWidths, [side]: width } }),
  resetSidebarWidths: () => set({ sidebarWidths: {} }),
  setUtilityTab: (utilityTab) => set({ utilityTab }),
  setUtilityFile: (utilityFile) => set({ utilityFile }),
  setUtilityTabs: (utilityTabs) => set({ utilityTabs }),
  setDiffView: (diffView) => set({ diffView }),
  setDiffWrap: (diffWrap) => set({ diffWrap }),
  setDiffTreeWidth: (diffTreeWidth) => set({ diffTreeWidth }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  openView: (id) => set(({ openViews }) => openViews.includes(id) ? {} : { openViews: [...openViews, id] }),
  closeView: (id) => set(({ openViews }) => ({ openViews: openViews.filter((view) => view !== id) })),
}), {
  name: layoutStorageKey,
  // Version 1 shuts the pane on Home once: it used to start open with nothing in it.
  version: 1,
  migrate: (stored) => ({ ...(stored as object), homeRightOpen: false }),
  partialize: ({ sidebarSort, peekTrigger, sidebarAlerts, doNotDisturb, leftOpen, homeRightOpen, summaryOpen, sidebarWidths, diffView, diffWrap, diffTreeWidth, utilityTab, lastThread, lastAgent, lastProject }) =>
    ({ sidebarSort, peekTrigger, sidebarAlerts, doNotDisturb, leftOpen, homeRightOpen, summaryOpen, sidebarWidths, diffView, diffWrap, diffTreeWidth, utilityTab, lastThread, lastAgent, lastProject }),
  merge: (stored, current) => {
    const parsed = savedLayout.safeParse(stored);
    if (!parsed.success) return current;
    // A value an earlier version did not save keeps its default.
    const saved = Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined));
    // A phone opens on the page, wherever it was left.
    return { ...current, ...saved, ...(onPhone() && { leftOpen: false, summaryOpen: false }) };
  },
}));
