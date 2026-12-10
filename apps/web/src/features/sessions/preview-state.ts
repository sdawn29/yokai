import { create } from 'zustand';
import { workspace } from '../../config/constants';
import type { HomeSearch, HomeSessionId, SampleSessionId } from './session-preview';

interface SessionPreviewState {
  lastHome: HomeSearch;
  drafts: Partial<Record<HomeSessionId, string>>;
  messages: Partial<Record<SampleSessionId, string[]>>;
  projectExpansion: Partial<Record<string, boolean>>;
  setLastHome(selection: HomeSearch): void;
  setDraft(id: HomeSessionId, draft: string): void;
  clearSentDraft(id: HomeSessionId, draft: string): void;
  addMessage(id: SampleSessionId, message: string): void;
  setProjectExpansion(changes: Record<string, boolean>): void;
}

/** Renderer-owned drafts and sample messages survive route switches. */
export const useSessionPreview = create<SessionPreviewState>()((set) => ({
  lastHome: { session: workspace.initialSession },
  drafts: {},
  messages: {},
  projectExpansion: {},
  setProjectExpansion: (changes) => set(({ projectExpansion }) => ({ projectExpansion: { ...projectExpansion, ...changes } })),
  setLastHome: (lastHome) => set({ lastHome }),
  setDraft: (id, draft) => set(({ drafts }) => ({ drafts: { ...drafts, [id]: draft } })),
  clearSentDraft: (id, draft) => set((state) => state.drafts[id]?.trim() === draft
    ? { drafts: { ...state.drafts, [id]: '' } } : state),
  addMessage: (id, message) => set(({ drafts, messages }) => ({
    drafts: { ...drafts, [id]: '' },
    messages: { ...messages, [id]: [...(messages[id] ?? []), message] },
  })),
}));
