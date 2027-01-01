import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createTheme, defaultPreferences } from '@yokai/workbench-contract';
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

interface Unsaved { patch: PreferencesPatch; timeout: ReturnType<typeof setTimeout> }
/** Changes on screen whose save has not started. An earlier save that ends meanwhile must not put its older values over them. */
const unsaved = new Set<Unsaved>();
const withUnsaved = (preferences: Preferences): Preferences =>
  [...unsaved].reduce((current, { patch }) => ({ ...current, ...patch }), preferences);

/** Shows a change at once, and goes back to what is saved if it could not be written. */
export function useSetPreferences() {
  const cache = useQueryClient();
  const { queryKey } = preferencesOptions;
  return useMutation({
    mutationKey: queryKey,
    mutationFn: (patch: PreferencesPatch) => workbenchClient.app.setPreferences(patch),
    onMutate: async (patch) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, (current) => withUnsaved({ ...(current ?? defaultPreferences), ...patch }));
    },
    onSuccess: (saved) => {
      // A later change still on its way is the newer one.
      if (cache.isMutating({ mutationKey: queryKey }) === 1) cache.setQueryData(queryKey, withUnsaved(saved));
    },
    onError: () => cache.invalidateQueries({ queryKey }),
  });
}

/** Shows a change while it is being chosen, and saves it once the choice rests: a dragged slider changes many times a second. */
export function useShowPreferences() {
  const cache = useQueryClient();
  const { mutate } = useSetPreferences();
  const pending = useRef<Unsaved>(undefined);
  function flush() {
    if (!pending.current) return;
    const { patch, timeout } = pending.current;
    clearTimeout(timeout);
    unsaved.delete(pending.current);
    pending.current = undefined;
    mutate(patch);
  }
  const save = useRef(flush);
  save.current = flush;
  useEffect(() => () => save.current(), []);
  return (patch: PreferencesPatch) => {
    const earlier = pending.current;
    clearTimeout(earlier?.timeout);
    cache.setQueryData(preferencesOptions.queryKey, (current) => ({ ...(current ?? defaultPreferences), ...patch }));
    // One write holds every change made since the last.
    pending.current = { patch: { ...earlier?.patch, ...patch }, timeout: setTimeout(() => save.current(), 200) };
    if (earlier) unsaved.delete(earlier);
    unsaved.add(pending.current);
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

/** A chosen font leads, and the default ones draw what it lacks or stand in where it is not installed. UI SDK has a variable of its own. */
function useFont(kind: 'sans' | 'mono', family: string) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const names = [`--font-${kind}`, `--ui-font-${kind}`];
    for (const name of names) root.style.removeProperty(name);
    if (!family) return;
    const stack = `"${family}", ${getComputedStyle(root).getPropertyValue(names[0]!)}`;
    for (const name of names) root.style.setProperty(name, stack);
  }, [kind, family]);
}

/** Puts the appearance choices on the document, where the stylesheet reads them. */
export function useAppearance() {
  const { textSize, motion, uiFont, codeFont, codeSize, conversationWidth, tabWidth } = usePreferences();
  useFont('sans', uiFont);
  useFont('mono', codeFont);
  useLayoutEffect(() => {
    const { style, dataset } = document.documentElement;
    dataset.width = conversationWidth;
    dataset.codeSize = String(codeSize);
    style.setProperty('--code-size', `${codeSize / 16}rem`);
    style.setProperty('--tab-width', String(tabWidth));
  }, [conversationWidth, codeSize, tabWidth]);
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
