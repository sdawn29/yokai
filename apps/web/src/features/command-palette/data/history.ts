import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';

const ids = z.array(z.string().min(1).max(4300)).max(500);
const saved = z.object({ pins: ids, recent: ids });

interface History {
  pins: string[];
  recent: string[];
  toggle(id: string): void;
  visit(id: string): void;
}

// Only identifiers are saved. Thread pins belong to the session and are shared with Home.
export const usePaletteHistory = create<History>()(persist((set) => ({
  pins: [],
  recent: [],
  toggle: id => set(({ pins }) => ({
    pins: pins.includes(id) ? pins.filter(key => key !== id) : [id, ...pins].slice(0, 500),
  })),
  visit: id => set(state => state.recent[0] === id ? state : { recent: [id, ...state.recent.filter(key => key !== id)].slice(0, 30) }),
}), {
  name: 'yokai:palette',
  partialize: ({ pins, recent }) => ({ pins, recent }),
  merge: (stored, current) => ({ ...current, ...saved.safeParse(stored).data }),
}));
