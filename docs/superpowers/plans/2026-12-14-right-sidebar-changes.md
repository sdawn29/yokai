# Right sidebar: Changes

Spec: `docs/superpowers/specs/2026-12-13-right-sidebar-design.md`, "Changes (plan 2)".

## Decisions

- **Reading Git** (`apps/desktop/src/projects/workspace-changes.ts`): plumbing commands only (`rev-parse`,
  `diff-index --name-status`, `ls-files --others`, `cat-file blob`), with fsmonitor, hooks, transports and
  lazy fetch off. Filters the repository configures are emptied, since comparing runs them. Working files are read through
  `readActivityFile`, so links are not followed. At most 100 files, 256 KiB a file, 2 MiB in all.
- **Action** `readWorkspaceChanges({ scope, requestId })` returns
  `{ repository, limited, files: [{ path, status: 'A'|'M'|'D', before?, after?, skipped? }] }`.
  The spec lists M and A; a deleted file needs D.
- **Saved per thread**, in `filesPane.changes`: source, hidden list, list share and up to 200 viewed marks.
  A mark is a fingerprint of the file's diff, so a further edit clears it.
- **Tab** kind `changes`, opened once. Desktop only.
- **Diff rendering** is shared with the conversation's tool diffs.

## Tasks

- [x] Git reader, with tests for modified, added, deleted, untracked, no commits, not a repository,
      bounds, binary, and a repository whose config tries to run a program.
- [x] Contract, IPC, preload and client for the action; saved state.
- [x] The Changes tab: Last turn, Uncommitted, list, header, Viewed, Open in Files.
- [x] Docs: WORKBENCH, SECURITY, spec.
