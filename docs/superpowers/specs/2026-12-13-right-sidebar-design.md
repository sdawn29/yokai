# Right sidebar: tabs, Files, Changes and Terminal

Mockup: `docs/mocks/right-sidebar.html`. It is the reference for layout and look. Where this document and the mockup differ, this document wins.

## Intent

The right pane shows one thing at a time and cannot grow past 480px, so reading a file or reviewing an agent's edits beside the conversation is cramped. The pane becomes a place to keep several things open, give one of them the whole window when needed, and get back to the conversation with one key.

## Goals

- Tabs that the person opens and closes. Nothing is open until asked for.
- A two-column Files page: the file on the left, the tree on the right, and the tree can be hidden.
- Full view: the pane fills the window, by button or by dragging its divider, and comes back the same way or with Escape.
- A Changes page: what the agent edited, reviewed file by file.
- A Terminal in the thread's folder.

## Non-goals

- A Browser tab in the desktop app. The fixture stays in the web preview.
- Editing files.
- Staging, committing or discarding from Changes.
- Side panes for Extensions, Tools or contributed views.

## Constraints

- The renderer stays unprivileged. Every new capability is a named, validated action on the preload bridge.
- Controls come from `@yokai/ui`, which wraps UI SDK.
- Flat and compact: edge to edge panels, rules instead of boxes, about 28px rows, color only for state.
- Saved state from today keeps loading.

## Approaches

**Where the tab state lives.** (a) In the saved per-thread Files pane state, extended with the open tabs. (b) In the renderer's layout storage. Chosen: (a). The pane already restores per thread after a restart, and tabs belong with the file they show.

**Full view.** (a) Let the existing sidebar splitter collapse the workspace column. (b) A separate overlay that reparents the pane. Chosen: (a). The pane never remounts, so scroll positions and, later, running terminals survive.

**Changes data.** (a) Only the diffs Yokai already records for each tool call. (b) Read Git for everything. (c) Records first, Git second. Chosen: (c). "Last turn" needs nothing new; "Uncommitted" adds a read-only Git action later.

## Delivery

Three plans, each shippable on its own.

1. Tabs, full view and two-column Files.
2. Changes: "Last turn", then "Uncommitted".
3. Terminal.

Workspace file search and "changed" marks in the tree are not in these three. They need a bounded find action of their own.

## Tabs

- Kinds in plan 1: `files`. The web preview also offers `browser`. Plan 2 adds `changes`, plan 3 adds terminals.
- Header: pill tabs, then a **+** button that opens a menu of kinds, then full view and collapse.
- Each pill has a close cross for the pointer; Delete or Backspace closes the focused tab from the keyboard. The cross is not a separate button, because a tab list may hold only tabs. Closing a tab selects its neighbour.
- Changes opens once; choosing it again selects it. Files and terminals open as often as asked (Files up to eight). The tree is shared between Files tabs; each tab has its own file.
- With no tabs, the pane shows one row per kind.
- The Files pill shows the selected file's name, or **Files** when none is selected.
- Open tabs and the active tab are saved per thread. A draft or a project overview keeps its tabs for the session only.
- A thread saved before this change opens the Files tab if it had a file or tab saved, and nothing otherwise.
- Pressing a file in the conversation opens it in the Files tab being read, else the first, adding one if needed.
- A closed Files tab forgets its file, except the last one: reopening Files returns to it.
- The "Show Files on Home" setting is unchanged: it decides whether the pane is shown.

## Width and full view

- The docked pane can be up to 1600px, still limited by the workspace's 360px minimum. Its default width is unchanged.
- Full view covers the conversation, up to the left sidebar, which stays usable. With that sidebar shut it reaches the section rail.
- Enter it with the header button, or drag the divider to within half of the workspace minimum of the sidebar, where **Release for full view** appears. The pane follows the pointer throughout; letting go short of that docks it. On the focused divider, Enter and End enter full view.
- Leave it with **Exit full view**, Escape, Enter on the divider, or by dragging it back. The previous width returns.
- The conversation keeps its layout and scroll position underneath and takes no focus while covered.
- Escape is left alone when a menu, dialog, text field or terminal has it.
- Full view is not saved. It stays across threads; leaving Home or closing the pane ends it.
- A pointer press or release slides the pane's edge (240ms growing, 200ms shrinking). Keyboard changes are instant; reduced motion keeps only a fade.
- Full view exists only when the pane is docked, at 960px and wider.

## Files

- At a pane width of 440px or more: the file on the left, the tree on the right. Narrower: the file above the tree.
- The divider sets the tree's share, 30% to 60%, saved per thread as today.
- A button in the file's header hides and shows the tree. Hidden or shown is saved per thread.
- With no file selected the left side says so, and the tree cannot be left hidden without a way back.
- The file header shows the name, its folder, a copy-path button and the tree button.
- Paths stay relative to the workspace in the header; the full path is the header's tooltip.

## Changes (plan 2)

- Two columns like Files: the diff on the left, the file list on the right, grouped by folder. The list can be hidden.
- **Last turn** lists what the last turn's completed edits touched, from recorded diffs. A file edited twice shows both edits in order. **Uncommitted** reads Git in the main process, bounded in files and bytes, and says so when a folder is not a repository.
- Each row shows A, M or D (deleted) and line counts. Totals and "n/m viewed" sit above the list.
- The diff header has the file's name and folder, Unified or Split, previous and next file, **Viewed** and **Open in Files**. Unchanged lines still fold.
- Viewed is remembered until that file changes again.

## Terminal (plan 3)

A terminal lets the renderer send keystrokes to a shell with the person's own rights. It gets its own section here and in `docs/SECURITY.md` before any code: who may open one, how input is bound to a session the main process created, what happens on close, quit and thread deletion, and which native dependency is added. Nothing in plans 1 or 2 adds it.

## Accessibility

Tabs use arrow keys; the close buttons and the + menu are reachable by keyboard; both dividers are keyboard-operable separators with names; focus returns to the button that was used when a view closes; motion respects reduced motion.

## Left to the builder

Component and file names, how widths are measured, and test fixtures.
