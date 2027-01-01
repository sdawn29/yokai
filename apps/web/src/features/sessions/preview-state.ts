import { create } from 'zustand';
import type { AgentAttachment, WorkspaceScope } from '@yokai/workbench-contract';
import type { HomeSearch, HomeSessionId, SampleSessionId } from './session-preview';

interface SessionPreviewState {
  lastHome: HomeSearch;
  fileTarget?: { scope: WorkspaceScope; open(path: string): void };
  planning: Partial<Record<HomeSessionId, boolean>>;
  setPlanning(id: HomeSessionId, value?: boolean): void;
  /** Threads whose conversation goes to a new agent with the next message. */
  including: Partial<Record<string, boolean>>;
  setIncluding(id: string, value: boolean): void;
  /** Q&A mode chosen for a thread that does not exist yet. */
  asking: boolean;
  setAsking(value: boolean): void;
  drafts: Partial<Record<HomeSessionId, string>>;
  /** Files waiting to go with each draft. */
  attachments: Partial<Record<HomeSessionId, AgentAttachment[]>>;
  messages: Partial<Record<SampleSessionId, string[]>>;
  projectExpansion: Partial<Record<string, boolean>>;
  /** Lines of an agent's work closed by hand while Settings opens them. The threads keep only what was opened. */
  shutWork: ReadonlySet<string>;
  setShutWork(id: string, shut: boolean): void;
  /** Limit warnings put away, each until the time its window resets. */
  dismissedLimits: Partial<Record<string, number>>;
  dismissLimit(id: string, until: number): void;
  /** The thread whose deletion was asked for outside its header menu. */
  deleteRequest?: string;
  setDeleteRequest(id?: string): void;
  /** The thread whose worktree is to be removed. */
  removeRequest?: string;
  setRemoveRequest(id?: string): void;
  renameRequest?: string;
  /** The thread being moved, and the paired Mac it goes to. Without one it comes to this Mac. */
  moveRequest?: { sessionId: string; machineId?: string };
  setMoveRequest(request?: { sessionId: string; machineId?: string }): void;
  setRenameRequest(id?: string): void;
  /** Marked unread by hand while open, so opening it does not clear the mark. */
  keptUnread?: string;
  setKeptUnread(id?: string): void;
  /** The thread just archived, so the sidebar can offer to bring it back. */
  archived?: { id: string; title: string };
  noteArchived(thread?: { id: string; title: string }): void;
  setLastHome(selection: HomeSearch): void;
  setDraft(id: HomeSessionId, draft: string): void;
  clearSentDraft(id: HomeSessionId, draft: string): void;
  setAttachments(id: HomeSessionId, change: (items: AgentAttachment[]) => AgentAttachment[]): void;
  addMessage(id: SampleSessionId, message: string): void;
  setProjectExpansion(changes: Record<string, boolean>): void;
}

/** Renderer-owned drafts and sample messages survive route switches. */
export const useSessionPreview = create<SessionPreviewState>()((set) => ({
  lastHome: {},
  planning: {},
  including: {},
  setIncluding: (id, value) => set(({ including }) => ({ including: { ...including, [id]: value } })),
  asking: false,
  setAsking: (asking) => set({ asking }),
  setPlanning: (id, value) => set(({ planning }) => ({ planning: { ...planning, [id]: value } })),
  drafts: {},
  attachments: {},
  messages: {},
  projectExpansion: {},
  shutWork: new Set(),
  setShutWork: (id, shut) => set(({ shutWork }) => {
    const next = new Set(shutWork);
    if (shut) next.add(id); else next.delete(id);
    return { shutWork: next };
  }),
  dismissedLimits: {},
  dismissLimit: (id, until) => set(({ dismissedLimits }) => ({ dismissedLimits: { ...dismissedLimits, [id]: until } })),
  setDeleteRequest: (deleteRequest) => set({ deleteRequest }),
  setRemoveRequest: (removeRequest) => set({ removeRequest }),
  setRenameRequest: (renameRequest) => set({ renameRequest }),
  noteArchived: (archived) => set({ archived }),
  setMoveRequest: (moveRequest) => set({ moveRequest }),
  setKeptUnread: (keptUnread) => set({ keptUnread }),
  setProjectExpansion: (changes) => set(({ projectExpansion }) => ({ projectExpansion: { ...projectExpansion, ...changes } })),
  setLastHome: (lastHome) => set({ lastHome }),
  setDraft: (id, draft) => set(({ drafts }) => ({ drafts: { ...drafts, [id]: draft } })),
  clearSentDraft: (id, draft) => set((state) => state.drafts[id]?.trim() === draft
    ? { drafts: { ...state.drafts, [id]: '' } } : state),
  setAttachments: (id, change) => set(({ attachments }) => ({ attachments: { ...attachments, [id]: change(attachments[id] ?? []) } })),
  addMessage: (id, message) => set(({ drafts, messages }) => ({
    drafts: { ...drafts, [id]: '' },
    messages: { ...messages, [id]: [...(messages[id] ?? []), message] },
  })),
}));
