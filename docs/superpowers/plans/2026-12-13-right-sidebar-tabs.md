# Right Sidebar Tabs, Full View and Two-Column Files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The right pane holds tabs that open on request, can fill the window, and shows Files as a file beside a tree.

**Architecture:** Open tabs live in the saved per-thread pane state, with a shared pure function that reads old saves. Full view is the existing right splitter collapsing the workspace side, drawn by positioning the pane over it so nothing remounts. Files keeps its data loading and changes only its layout and header.

**Tech Stack:** React 19, Tailwind 4, UI SDK 0.1.0-beta.24 (`Tabs`, `Menu`, `Resizable`), Zod, Electron, `node:test` with Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-right-sidebar-design.md`. Look: `docs/mocks/right-sidebar.html`. This is plan 1 of 3; Changes and Terminal are not part of it.

## Global Constraints

- Controls come from `@yokai/ui`. `ResizablePanel` pads 16px by default; every panel here sets `p-0!`.
- Flat and compact: rules instead of boxes, about 28px rows, color only for state. The pane header stays 44px (`min-h-toolbar`).
- Pane width: `{ min: 214, max: 1600 }`. Workspace minimum stays 360px, dock breakpoint 960px, default pane width unchanged.
- Files is two columns at a pane width of 440px or more. Tree share 30 to 60 percent.
- Old saved pane state must still parse and load.
- No new dependencies. No new IPC actions. Tests use mocks only.
- Do not commit `docs/mocks/right-sidebar.html` unless asked.

**Commands** (from the repository root):

- One desktop test: `pnpm build && pnpm --filter @yokai/desktop exec node --test --test-name-pattern="<name>" dist/compiled/test/desktop.test.js`
- Unit tests: `pnpm test`
- Gate: `pnpm typecheck && pnpm lint && pnpm test && pnpm test:desktop`

## Review Focus

1. A thread saved by today's build (a `file` and `tab: 'files'`, or `tab: 'browser'` from the web preview) should open with Files, or with the launcher, and never with an empty or broken tab. Pinned in Task 1.
2. Pressing a file in the conversation while the pane is closed and Files is not open should open both and land on the line. Pinned in Task 2.
3. Escape while the + menu is open in full view should close the menu only. Pinned in Task 3.
4. Narrowing the window below 960px during full view should return to the normal bottom pane with the conversation usable. Pinned in Task 3.
5. Hiding the tree with no file selected should leave a visible way to bring it back, including after a restart. Pinned in Task 4.

---

### Task 1: Saved tab state

**Files:**
- Modify: `packages/workbench-contract/src/agents.ts` (`workspacePaneWidth`, `workspaceFilesState`, `setWorkspaceFilesState` args and its refine), `packages/workbench-contract/src/index.ts`
- Modify: `apps/desktop/src/agents/sessions.ts` (`clearWorkspacePaths`, `setWorkspaceFilesState`), `apps/desktop/src/storage/workbench-database.ts` (`removeProject`)
- Test: `apps/desktop/test/core.test.ts`

**Interfaces:**
- Produces: `workspacePaneTabs = ['browser', 'files'] as const`; `type WorkspacePaneTab`
- Produces: `WorkspaceFilesState` gains `tabs?: WorkspacePaneTab[]` (unique, max 2) and `treeHidden?: boolean`; `setWorkspaceFilesState` accepts both, and either alone satisfies the refine
- Produces: `openPaneTabs(pane?: Partial<Pick<WorkspaceFilesState, 'tabs' | 'tab' | 'file'>>): WorkspacePaneTab[]`

- [ ] **Step 1: Write the failing test**

```ts
test('open pane tabs come from saved tabs, or from what an older save shows', () => {
  assert.deepEqual(openPaneTabs(undefined), []);
  assert.deepEqual(openPaneTabs({}), []);
  assert.deepEqual(openPaneTabs({ tab: 'files' }), ['files']);
  assert.deepEqual(openPaneTabs({ file: { path: '/a/b.ts' } }), ['files']);
  assert.deepEqual(openPaneTabs({ tab: 'browser' }), ['browser']);
  // Saved tabs win, including none.
  assert.deepEqual(openPaneTabs({ tabs: [], tab: 'files', file: { path: '/a/b.ts' } }), []);
});
```

In the same file, assert the action schema accepts `{ sessionId, tabs: [] }` and `{ sessionId, treeHidden: true }`, rejects `{ sessionId, tabs: ['files', 'files'] }`, and accepts `width: 1600` but not `1601`.

- [ ] **Step 2: Run `pnpm test`.** Expected: build fails, `openPaneTabs` is not exported.
- [ ] **Step 3: Implement.** Raise `workspacePaneWidth.max` to 1600. `openPaneTabs` returns `pane.tabs` when present, else `[pane.tab ?? 'files']` when `tab` or `file` is set, else `[]`. Carry `tabs` and `treeHidden` through the session merge the same way `treeWidthPercent` is carried. Keep `tabs` and `treeHidden` when a project is removed: add them to the kept fields in `clearWorkspacePaths` and to the `IS NOT NULL` condition in `removeProject`.
- [ ] **Step 4: Run `pnpm test`.** Expected: all pass.
- [ ] **Step 5: Commit** `feat: save the right pane's open tabs`

---

### Task 2: Tabs that open on request

**Files:**
- Create: `packages/ui/src/tabs/pane-tabs.tsx`
- Delete: `packages/ui/src/tabs/tabs.tsx` if `rg PanelTabs` shows no other user after this task
- Modify: `packages/ui/src/index.ts`, `apps/web/src/app/layout-state.ts`, `apps/web/src/app/workspace-frame.tsx` (the jump button becomes `Jump to side pane`), `apps/web/src/features/sessions/home-page.tsx`, `apps/web/src/features/sessions/components/home-utility.tsx`, `.../workspace-files.tsx`
- Test: `apps/desktop/test/desktop.test.ts`
- Docs: `docs/WORKBENCH.md` (the Home pane paragraphs), `docs/DECISIONS.md` (the right-sidebar entry)

**Interfaces:**
- Consumes: `openPaneTabs`, `WorkspacePaneTab`, `workspacePaneTabs`
- Produces:

```ts
export interface PaneTab<Value extends string> { value: Value; label: string; icon: ReactNode; content: ReactNode }
export function PaneTabs<Value extends string>(props: {
  label: string;
  tabs: readonly PaneTab<Value>[];           // open tabs, in order
  value: Value | undefined;
  onChange(value: Value): void;
  onClose(value: Value): void;
  additions: readonly { value: Value; label: string; icon: ReactNode }[];
  onAdd(value: Value): void;                 // also selects when already open
  actions?: ReactNode;                       // right end of the header
}): ReactNode;
```

- Produces: `LayoutState.utilityTabs: WorkspacePaneTab[]` with `setUtilityTabs(tabs)`; used for drafts, project overviews and the web preview; not persisted
- Produces: `WorkspaceFiles` gains `onFileChange(path: string | undefined): void`, called with the restored path at mount and on every selection

- [ ] **Step 1: Write the failing test** `the side pane opens tabs on request and keeps them per thread`, reusing the setup of the `Files restores each conversation's…` test (two threads in one project):

```ts
const pane = page.getByRole('complementary', { name: 'Additional windows' });
assert.equal(await pane.getByRole('tab').count(), 0);
await pane.getByRole('button', { name: 'Files', exact: true }).press('Enter');    // launcher row
await pane.getByRole('tab', { name: 'Files', exact: true }).waitFor();
// open source/draft.txt from the tree
await pane.getByRole('tab', { name: 'draft.txt' }).waitFor();                      // tab takes the file name
// second thread: no tabs. Back to the first: the draft.txt tab is still there.
await pane.getByRole('tab', { name: 'draft.txt' }).press('Delete');
assert.equal(await pane.getByRole('tab').count(), 0);
await pane.getByRole('button', { name: 'Add to the side pane' }).click();
await page.getByRole('menuitem', { name: 'Files' }).click();
await pane.getByText('The last file I opened').waitFor();                          // returns to the file
// after relaunch: the tab is restored and selected
```

In the Codex test that presses a `result.ts:60` button with the pane collapsed, first close the Files tab, then keep its existing assertions (Review Focus 2).

- [ ] **Step 2: Run that test.** Expected: FAIL, no launcher button named `Files`.
- [ ] **Step 3: Build `PaneTabs`.** Pills as in the mockup: a `rounded-full` wrapper holding `TabsTab` and a close button labelled `Close <label>`; Delete on a tab closes it; closing selects the previous neighbour, else the next; the active pill scrolls into view; long labels truncate. The **+** button is labelled `Add to the side pane` and opens a UI SDK `Menu` with left-aligned icon rows. With no tabs, the body lists `additions` as full-width rows. Keep the CSS from `ui-focus-inside` on tabs.
- [ ] **Step 4: Wire Home.** The open tabs are `openPaneTabs(savedPane)` for a thread and `utilityTabs` otherwise, filtered to the kinds offered (`files`; also `browser` when `workbenchClient.mode === 'preview'`). Active is the saved `tab` when open, else the first. Every change saves `{ tabs, tab }` through `updateUtility`. A file pressed in the conversation saves `{ open: true, tab: 'files', tabs: <open tabs plus files> }`. The Files panel stays a `section` named `Files`. Its pill label is the selected file's base name. The Files content no longer pads or scrolls the pane itself.
- [ ] **Step 5: Update tests that assumed Files was already open.** Add a helper `openFiles(page)` that clicks the launcher row when no tab exists, and use it where tests waited for the `Files` heading. The 44px toolbar check measures the tab header instead.
- [ ] **Step 6: Run `pnpm test:desktop`.** Expected: all pass.
- [ ] **Step 7: Update the two docs, then commit** `feat: open right pane tabs on request`

---

### Task 3: Width and full view

**Files:**
- Modify: `apps/web/src/features/sessions/home-page.tsx`, `apps/web/src/app/sidebar-resize-handle.tsx`, `apps/web/src/app/workspace-frame.tsx`, `apps/web/src/app/style.css`, `apps/web/src/features/sessions/components/home-utility.tsx`, `packages/ui/src/icons.tsx` and `index.ts`
- Test: `apps/desktop/test/desktop.test.ts`
- Docs: `docs/WORKBENCH.md`

**Interfaces:**
- Produces: `ExpandIcon`, `CollapseIcon` (Phosphor `ArrowsOutSimple`, `ArrowsInSimple`)
- Produces: `SidebarResizeHandle` gains `full?: boolean` and `onFullChange?(full: boolean): void`
- Produces: `RightPane.content` becomes `ReactNode | ((view: { full: boolean; setFull?(full: boolean): void }) => ReactNode)`; `setFull` is undefined when the pane is not docked
- Produces: `.workspace-shell[data-pane-full="true"]`

- [ ] **Step 1: Write the failing test** `the side pane fills the window and comes back`, at 1280×800 with a long mock reply in the log:

```ts
const width = () => pane.evaluate((e) => e.getBoundingClientRect().width);
const before = await width();
const scrolled = await log.evaluate((e) => (e.scrollTop = 40));
await pane.getByRole('button', { name: 'Full view' }).click();
assert.equal(await width(), 1280 - 48);
assert.equal(await page.locator('.workspace-main').getAttribute('inert'), '');
await page.keyboard.press('Escape');
assert.equal(await width(), before);
assert.equal(await log.evaluate((e) => e.scrollTop), scrolled);

await rightDivider.press('End');          // full
await pane.getByRole('button', { name: 'Exit full view' }).waitFor();
await rightDivider.press('Enter');        // back
assert.equal(await width(), before);
// drag the divider to x = 60: full. Drag it back to the middle: docked.
// In full view open the + menu, press Escape: menu closed, still full (Review Focus 3).
// In full view set the content size to 900x700: pane is docked below, main not inert (Review Focus 4).
```

In the existing test that does `rightDivider.press('End')`, End now means full view: assert that, press Enter, and reach the widest docked size with `ArrowLeft` presses for the checks that follow.

- [ ] **Step 2: Run that test.** Expected: FAIL, no `Full view` button.
- [ ] **Step 3: Splitter.** On the right side only, the far panel is `collapsible` with `minSize={`${workspaceMin + leftWidth}px`}` and the near panel has no `maxSize` (the far minimum enforces it). `layout[1] === 0` means full: call `onFullChange(true)` and do not save a width. In full view pass `layout={[100, 0]}`.
- [ ] **Step 4: Frame and styles.** `full` is state in `WorkspaceFrame`, true only while docked and open; reset it when `rightPane.size?.sessionId` or `open` changes. When full: the pane is `position: absolute; inset: 0 0 0 var(--activity-rail-width)` above the workspace and section sidebar; `main` and `.context-sidebar` are `inert`; the right splitter handle stays above the pane, offset to the rail's edge; the pane header gets `padding-inline-start: max(0px, calc(var(--traffic-light-inset) - var(--activity-rail-width)))` and the same drag and no-drag regions as the other headers. Escape leaves full view unless the event is default-prevented or its target is inside `input, textarea, [contenteditable], [role=menu], [role=dialog]`. The header button reads `Full view`, and `Exit full view` with an `Esc` hint while full.
- [ ] **Step 5: Run `pnpm test:desktop`.** Expected: all pass.
- [ ] **Step 6: Update `docs/WORKBENCH.md`, then commit** `feat: let the right pane fill the window`

---

### Task 4: File beside the tree

**Files:**
- Modify: `apps/web/src/features/sessions/components/workspace-files.tsx`, `.../activity-file-preview.tsx`, `packages/ui/src/icons.tsx` and `index.ts`
- Test: `apps/desktop/test/desktop.test.ts`
- Docs: `docs/WORKBENCH.md`

**Interfaces:**
- Consumes: `treeHidden`, `treeWidthPercent`, `CopyButton` from `@yokai/ui`
- Produces: `TreeViewIcon` (Phosphor `TreeStructure`)
- Produces: `ActivityFilePreview` gains `display: string` (path relative to its workspace root) and `actions: ReactNode` (right end of its header)

- [ ] **Step 1: Change the existing Files state test to the new layout.** At its narrow width the preview is above the tree (`previewBounds.y < treeBounds.y`); the divider's value is now the preview's share, so the saved `treeWidthPercent` is within 1 of `100 - aria-valuenow`, and drag directions invert.
- [ ] **Step 2: Add the failing test** `Files shows the file beside a tree that can be hidden`:

```ts
// full view, then open notes/note.txt
assert.ok(previewBounds.x < treeBounds.x && Math.abs(previewBounds.y - treeBounds.y) < 60);
await pane.getByRole('button', { name: 'Hide file tree' }).press('Enter');
assert.equal(await tree.isVisible(), false);
assert.equal(await preview.evaluate((e) => e.scrollWidth <= e.clientWidth), true);
// relaunch: tree still hidden, note.txt still open
await pane.getByRole('button', { name: 'Show file tree' }).press('Enter');
await tree.waitFor();
// second thread, no file selected: hide the tree, relaunch, `Show file tree` is visible (Review Focus 5)
```

Also assert the header shows `note.txt` and `notes`, and that the copy button is named `Copy path`.

- [ ] **Step 3: Run both tests.** Expected: FAIL.
- [ ] **Step 4: Implement.** `Resizable` is horizontal at 440px or wider (measure the section with a `ResizeObserver`), vertical below; key it on orientation. First panel is the preview (`minSize={40}`), second the tree (`minSize={30}`, `maxSize={60}`, `collapsible`). Control the layout from `treeWidthPercent`, and `[100, 0]` when hidden; save the share on commit, and `treeHidden` when it collapses or the button is pressed. Dragging the divider past the tree's midpoint hides it. The header shows the file name, its folder in subtle text with the full path as the title, a `CopyButton` labelled `Copy path`, and the tree toggle with `aria-pressed`. The empty state keeps the toggle. Keep the tree mounted while hidden so its expanded folders and scroll survive.
- [ ] **Step 5: Run the gate.** Expected: all pass.
- [ ] **Step 6: Update `docs/WORKBENCH.md`, then commit** `feat: show Files as a file beside its tree`

- [ ] **Final check:** run the desktop app and compare the three states (tabs, full view, two-column Files) with `docs/mocks/right-sidebar.html`, at 1280×800 and 760×560.
