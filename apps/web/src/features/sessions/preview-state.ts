import { create } from 'zustand';
import { workspace } from '../../config/constants';
import type { SampleSessionId } from './session-preview';

interface SessionPreviewState {
  lastSession: SampleSessionId;
  drafts: Partial<Record<SampleSessionId, string>>;
  messages: Partial<Record<SampleSessionId, string[]>>;
  setLastSession(id: SampleSessionId): void;
  setDraft(id: SampleSessionId, draft: string): void;
  addMessage(id: SampleSessionId, message: string): void;
}

/** Sample conversations and drafts survive route switches for the current launch. */
export const useSessionPreview = create<SessionPreviewState>()((set) => ({
  lastSession: workspace.initialSession,
  drafts: {},
  messages: {},
  setLastSession: (lastSession) => set({ lastSession }),
  setDraft: (id, draft) => set(({ drafts }) => ({ drafts: { ...drafts, [id]: draft } })),
  addMessage: (id, message) => set(({ drafts, messages }) => ({
    drafts: { ...drafts, [id]: '' },
    messages: { ...messages, [id]: [...(messages[id] ?? []), message] },
  })),
}));
