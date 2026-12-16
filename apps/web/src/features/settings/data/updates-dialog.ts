import { create } from 'zustand';
import type { ProviderUpdates } from '@yokai/workbench-contract';

interface UpdatesDialog {
  /** The updates listed in the dialog; they stay listed while they run. Empty when it is closed. */
  reviewing: ProviderUpdates['updates'];
  review(updates: ProviderUpdates['updates']): void;
  close(): void;
}

/** Opened from the rail and from a provider's own page. */
export const useUpdatesDialog = create<UpdatesDialog>((set) => ({
  reviewing: [],
  review: (reviewing) => set({ reviewing }),
  close: () => set({ reviewing: [] }),
}));
