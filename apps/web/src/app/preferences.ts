import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createTheme, defaultPreferences } from '@yokai/workbench-contract';
import type { PreferencesPatch } from '@yokai/workbench-contract';
import { workbenchClient } from '../platform/client';

export const preferencesOptions = queryOptions({
  queryKey: ['preferences'],
  queryFn: () => workbenchClient.app.preferences(),
  staleTime: Infinity,
  gcTime: Infinity,
});

export function usePreferences() {
  return useQuery(preferencesOptions).data ?? defaultPreferences;
}

/** Shows a change at once, and goes back to what is saved if it could not be written. */
export function useSetPreferences() {
  const cache = useQueryClient();
  const { queryKey } = preferencesOptions;
  return useMutation({
    mutationKey: queryKey,
    mutationFn: (patch: PreferencesPatch) => workbenchClient.app.setPreferences(patch),
    onMutate: async (patch) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, (current) => ({ ...(current ?? defaultPreferences), ...patch }));
    },
    onSuccess: (saved) => {
      // A later change still on its way is the newer one.
      if (cache.isMutating({ mutationKey: queryKey }) === 1) cache.setQueryData(queryKey, saved);
    },
    onError: () => cache.invalidateQueries({ queryKey }),
  });
}

/** Shows a change while it is being chosen, and saves it once the choice rests: a dragged slider changes many times a second. */
export function useShowPreferences() {
  const cache = useQueryClient();
  const { mutate } = useSetPreferences();
  const pending = useRef<{ patch: PreferencesPatch; timeout: ReturnType<typeof setTimeout> }>(undefined);
  function flush() {
    if (!pending.current) return;
    const { patch, timeout } = pending.current;
    clearTimeout(timeout);
    pending.current = undefined;
    mutate(patch);
  }
  const save = useRef(flush);
  save.current = flush;
  useEffect(() => () => save.current(), []);
  return (patch: PreferencesPatch) => {
    clearTimeout(pending.current?.timeout);
    cache.setQueryData(preferencesOptions.queryKey, (current) => ({ ...(current ?? defaultPreferences), ...patch }));
    // One write holds every change made since the last.
    pending.current = { patch: { ...pending.current?.patch, ...patch }, timeout: setTimeout(() => save.current(), 200) };
  };
}

const lightQuery = () => window.matchMedia('(prefers-color-scheme: light)');
function watchScheme(changed: () => void) {
  const query = lightQuery();
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

export function useResolvedTheme(): 'dark' | 'light' {
  const { theme } = usePreferences();
  const light = useSyncExternalStore(watchScheme, () => lightQuery().matches);
  return theme === 'system' ? light ? 'light' : 'dark' : theme;
}

export function useTheme() {
  const mode = useResolvedTheme();
  const seed = usePreferences().themes[mode];
  return useMemo(() => createTheme(seed, mode), [seed, mode]);
}

/** Puts the appearance choices on the document, where the stylesheet reads them. */
export function useAppearance() {
  const { textSize, motion } = usePreferences();
  const theme = useTheme();
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Every color changes in one frame. Fading each control would show two themes at once.
    root.dataset.themeChanging = '';
    root.dataset.theme = theme.mode;
    for (const [name, color] of Object.entries(theme.colors)) root.style.setProperty(`--color-${name}`, color);
    for (const [name, color] of Object.entries(theme.syntax)) root.style.setProperty(`--syntax-${name}`, color);
    void getComputedStyle(root).color;
    const frame = requestAnimationFrame(() => { delete root.dataset.themeChanging; });
    return () => cancelAnimationFrame(frame);
  }, [theme]);
  useLayoutEffect(() => {
    Object.assign(document.documentElement.dataset, { textSize, motion });
    const system = window.matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => {
      if (!system.matches && motion !== 'reduced') return;
      for (const animation of document.getAnimations()) {
        if (animation.id === 'workbench-change') animation.cancel();
      }
    };
    settle();
    system.addEventListener('change', settle);
    return () => system.removeEventListener('change', settle);
  }, [textSize, motion]);
}
