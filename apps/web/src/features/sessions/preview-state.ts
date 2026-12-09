import { create } from 'zustand';
import { workspace } from '../../config/constants';
import type { HomeSessionId, SampleSessionId } from './session-preview';

type HomeSelection = { session: HomeSessionId } | { project: string };

interface SessionPreviewState {
  lastHome: HomeSelection;
  drafts: Partial<Record<HomeSessionId, string>>;
  messages: Partial<Record<SampleSessionId, string[]>>;
  setLastHome(selection: HomeSelection): void;
  setDraft(id: HomeSessionId, draft: string): void;
  clearSentDraft(id: HomeSessionId, draft: string): void;
  addMessage(id: SampleSessionId, message: string): void;
}

/** Renderer-owned drafts and sample messages survive route switches. */
export const useSessionPreview = create<SessionPreviewState>()((set) => ({
  lastHome: { session: workspace.initialSession },
  drafts: {},
  messages: {},
  setLastHome: (lastHome) => set({ lastHome }),
  setDraft: (id, draft) => set(({ drafts }) => ({ drafts: { ...drafts, [id]: draft } })),
  clearSentDraft: (id, draft) => set((state) => state.drafts[id]?.trim() === draft
    ? { drafts: { ...state.drafts, [id]: '' } } : state),
  addMessage: (id, message) => set(({ drafts, messages }) => ({
    drafts: { ...drafts, [id]: '' },
    messages: { ...messages, [id]: [...(messages[id] ?? []), message] },
  })),
}));
