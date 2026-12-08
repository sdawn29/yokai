import { create } from 'zustand';
import { workspace } from '../../config/constants';
import type { HomeSessionId, SampleSessionId } from './session-preview';

interface SessionPreviewState {
  lastSession: HomeSessionId;
  drafts: Partial<Record<HomeSessionId, string>>;
  messages: Partial<Record<SampleSessionId, string[]>>;
  setLastSession(id: HomeSessionId): void;
  setDraft(id: HomeSessionId, draft: string): void;
  clearSentDraft(id: HomeSessionId, draft: string): void;
  addMessage(id: SampleSessionId, message: string): void;
}

/** Renderer-owned drafts and sample messages survive route switches. */
export const useSessionPreview = create<SessionPreviewState>()((set) => ({
  lastSession: workspace.initialSession,
  drafts: {},
  messages: {},
  setLastSession: (lastSession) => set({ lastSession }),
  setDraft: (id, draft) => set(({ drafts }) => ({ drafts: { ...drafts, [id]: draft } })),
  clearSentDraft: (id, draft) => set((state) => state.drafts[id]?.trim() === draft
    ? { drafts: { ...state.drafts, [id]: '' } } : state),
  addMessage: (id, message) => set(({ drafts, messages }) => ({
    drafts: { ...drafts, [id]: '' },
    messages: { ...messages, [id]: [...(messages[id] ?? []), message] },
  })),
}));
