# Keyboard shortcuts

**Goal:** every action worth a key has one, keys can be changed in Settings, and hints show beside the options.

**Approach:** one renderer-side list of actions and default keys (`apps/web/src/features/shortcuts`), with overrides
saved in `localStorage`. One window listener dispatches to whatever is mounted and able to act. The native menu was
rejected: it needs syncing across processes and does not work in the web preview.

**Rules:** a key needs ⌘/Ctrl or ⌥. Editing, window, reload and zoom keys are reserved. A taken key is moved only
after asking. Allow, Deny, Escape and tab Delete stay fixed.

- [ ] `chords.ts` (pure) with `chords.test.ts`: read, format and reserve key combinations.
- [ ] `actions.ts`, `store.ts`, `use-shortcut.ts`: the list, saved overrides, dispatch and hints.
- [ ] Register handlers where each action lives, including the right sidebar's tabs.
- [ ] Hints in menus, tooltips, sidebar actions, the Search palette and the slash menu.
- [ ] Settings / Shortcuts: record, clear, reset, resolve conflicts.
- [ ] Docs, typecheck, lint, tests, and a check in the running app.
