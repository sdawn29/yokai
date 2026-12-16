import { useEffect, useLayoutEffect, useRef } from 'react';
import { create } from 'zustand';
import { nativeTrafficLights } from '../../platform/client';
import type { ActionId } from './actions';
import { ariaChord, chordFrom, formatChord } from './chords';
import type { KeyPress } from './chords';
import { actionWith, chordOf, useShortcuts } from './store';

export const mac = nativeTrafficLights || /Mac/i.test(navigator.userAgent);

interface Handler { run(): void; fallback: boolean }

/** What can act on each action right now. An action with nothing here is unavailable. */
export const useHandlers = create<Partial<Record<ActionId, readonly Handler[]>>>()(() => ({}));

const preferred = (handlers: readonly Handler[] | undefined) =>
  [...handlers ?? []].reverse().find((handler) => !handler.fallback) ?? handlers?.at(-1);

export function runAction(id: ActionId) {
  preferred(useHandlers.getState()[id])?.run();
}

/** Makes an action available while the component is mounted and `run` is given. A fallback yields to any other. */
export function useShortcut(id: ActionId, run: (() => void) | undefined, { fallback = false } = {}) {
  const latest = useRef(run);
  useLayoutEffect(() => { latest.current = run; });
  const available = Boolean(run);
  useEffect(() => {
    if (!available) return;
    const handler: Handler = { run: () => latest.current?.(), fallback };
    useHandlers.setState((state) => ({ [id]: [...state[id] ?? [], handler] }));
    return () => useHandlers.setState((state) => ({ [id]: (state[id] ?? []).filter((item) => item !== handler) }));
  }, [id, available, fallback]);
}

/** The one listener behind every shortcut. */
export function useShortcutDispatcher() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const chord = chordFrom(event, mac);
      const action = chord && actionWith(chord, useShortcuts.getState().overrides);
      if (!action) return;
      // Command and Backspace deletes a line while typing.
      if (chord === 'mod+backspace' && event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return;
      const handler = preferred(useHandlers.getState()[action.id]);
      if (!handler) return;
      event.preventDefault();
      // A dialog keeps the keyboard to itself, and a held key acts once.
      if (event.repeat || document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"], dialog[open]')) return;
      handler.run();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** Whether a key press is the one set for an action, for a field that handles it itself. */
export function isShortcut(id: ActionId, press: KeyPress) {
  const chord = chordOf(id, useShortcuts.getState().overrides);
  return Boolean(chord) && chordFrom(press, mac, id) === chord;
}

/** An action's key as it reads and as `aria-keyshortcuts` spells it, both absent when it has none. */
export function useHint(id: ActionId): { text?: string; aria?: string } {
  const chord = useShortcuts((state) => chordOf(id, state.overrides));
  return chord ? { text: formatChord(chord, mac), aria: ariaChord(chord, mac) } : {};
}
