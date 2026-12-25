/** How big pages and pictures came out, so what loads again holds its place. Only sizes are kept, never content. */
const storageKey = 'yokai.sizes';
const limit = 500;
let sizes: Map<string, number[]> | undefined;
let saving: number | undefined;

function load() {
  if (sizes) return sizes;
  sizes = new Map();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(saved)) for (const entry of saved) {
      const [key, value] = Array.isArray(entry) ? entry : [];
      if (typeof key === 'string' && Array.isArray(value) && value.every((n) => typeof n === 'number' && n > 0 && n < 1e6)) sizes.set(key, value);
    }
  } catch {
    // Unreadable sizes are measured again.
  }
  return sizes;
}

export const rememberedSize = (key: string) => load().get(key);

export function rememberSize(key: string, value: number[]) {
  const all = load();
  if (all.get(key)?.join() === value.join()) return;
  all.delete(key);
  all.set(key, value);
  if (all.size > limit) all.delete(all.keys().next().value!);
  // A moving page reports often, so writes are gathered.
  saving ??= window.setTimeout(() => {
    saving = undefined;
    try {
      localStorage.setItem(storageKey, JSON.stringify([...all]));
    } catch {
      // Without room, sizes last until the window closes.
    }
  }, 500);
}
