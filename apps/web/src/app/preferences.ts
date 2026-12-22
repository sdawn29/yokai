import { useLayoutEffect, useSyncExternalStore } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { defaultPreferences } from '@yokai/workbench-contract';
import type { Preferences, PreferencesPatch } from '@yokai/workbench-contract';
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

/** Puts the appearance choices on the document, where the stylesheet reads them. */
export function useAppearance() {
  const { textSize, motion, palette }: Preferences = usePreferences();
  const theme = useResolvedTheme();
  useLayoutEffect(() => {
    Object.assign(document.documentElement.dataset, { theme, palette, textSize, motion });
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
  }, [theme, palette, textSize, motion]);
}
