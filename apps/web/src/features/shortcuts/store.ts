import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { shortcutStorageKey } from '../../config/constants';
import { actionList } from './actions';
import type { ActionId } from './actions';
import { isReserved } from './chords';
import type { Chord } from './chords';

/** Only what differs from the defaults is saved. `null` is an action left without a key. */
export type Overrides = Partial<Record<ActionId, Chord | null>>;

export function chordOf(id: ActionId, overrides: Overrides): Chord | undefined {
  const override = overrides[id];
  if (override !== undefined) return override ?? undefined;
  return actionList.find((action) => action.id === id)?.chord;
}

export const actionWith = (chord: Chord, overrides: Overrides, except?: ActionId) =>
  actionList.find((action) => action.id !== except && chordOf(action.id, overrides) === chord);

interface ShortcutState {
  overrides: Overrides;
  /** Takes the key from whichever action had it. */
  assign(id: ActionId, chord: Chord): void;
  clear(id: ActionId): void;
  reset(id: ActionId): void;
  resetAll(): void;
}

function changed(overrides: Overrides, id: ActionId, chord: Chord | null): Overrides {
  const next: Overrides = { ...overrides, [id]: chord };
  if ((chord ?? undefined) === actionList.find((action) => action.id === id)?.chord) delete next[id];
  return next;
}

const saved = z.object({ overrides: z.record(z.string(), z.string().max(40).nullable()) });

export const useShortcuts = create<ShortcutState>()(persist((set) => ({
  overrides: {},
  assign: (id, chord) => set(({ overrides }) => {
    if (isReserved(chord)) return {};
    const holder = actionWith(chord, overrides, id);
    return { overrides: changed(holder ? changed(overrides, holder.id, null) : overrides, id, chord) };
  }),
  clear: (id) => set(({ overrides }) => ({ overrides: changed(overrides, id, null) })),
  // A default that another action has since taken comes back to its owner.
  reset: (id) => set(({ overrides }) => {
    const next = { ...overrides };
    delete next[id];
    const chord = chordOf(id, next);
    const holder = chord && actionWith(chord, next, id);
    return { overrides: holder ? changed(next, holder.id, null) : next };
  }),
  resetAll: () => set({ overrides: {} }),
}), {
  name: shortcutStorageKey,
  partialize: ({ overrides }) => ({ overrides }),
  merge: (stored, current) => {
    const parsed = saved.safeParse(stored);
    if (!parsed.success) return current;
    const known = Object.entries(parsed.data.overrides).filter(([id, chord]) =>
      actionList.some((action) => action.id === id) && (chord === null || !isReserved(chord)));
    return { ...current, overrides: Object.fromEntries(known) as Overrides };
  },
}));
