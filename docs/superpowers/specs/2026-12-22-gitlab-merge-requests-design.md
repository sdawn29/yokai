# GitLab merge requests, part 1: read

Status: draft for approval. Mock: `docs/mocks/gitlab-mr-pane.html`.

## Intent

A GitLab extension adds a **Merge requests** tab to the right pane for the open project, so merge requests can be read without leaving the thread. It comes first in three parts: read, then act (comment, approve, create), then Yokai (agent review, send to thread).

## In scope

- The request for the checked out branch at the top, or a line saying the branch has none.
- Open requests, split into **For review** (not yours) and **Yours**, with search.
- One request: **Overview** (description, pipeline and failed jobs, approvals, conflicts, merged), **Changes** (one file's diff open at a time), **Comments** (read only).
- **Open in GitLab** and copy branch name.
- Setup states: `glab` missing, not signed in, not a GitLab project, no project, load failed.
- Staying trusted after a restart.

## Not in scope

Posting anything, approving, creating a request, the **Review** tab, **Send to thread**, more than one repository, GitHub. Nothing in this part writes to GitLab.

## Approaches

How the extension reaches GitLab:

1. **The extension runs `glab` itself (chosen).** It is trusted code and may already start programs; it only lacks `PATH` and `HOME`. Smallest change, and GitLab stays out of the core.
2. **The core runs `glab` for the extension.** A narrower door, but it needs a general "run a program" call with its own rules, and arbitrary extension code can go around it anyway.
3. **The extension uses a GitLab token through the existing credential broker.** No subprocess, but the broker serves one fixed endpoint and not views, and the person would make and paste a token although `glab` is signed in.

## Design

### Running `glab`

- A manifest may declare `"programs": ["glab"]`. Names only, no paths or arguments.
- Main finds each on the person's `PATH`, then `/opt/homebrew/bin` and `/usr/local/bin`, and starts that extension's process with `HOME` and a `PATH` of those folders and the system ones. It also passes `USER`, `TMPDIR`, the proxy variables and where `glab` keeps its settings, when set; never a token. An extension that declares nothing still gets an empty environment.
- The trust question lists the programs.
- The declaration is what the person is told, not a limit: trusted code can run anything.
- Every `glab` call has its own 20 second limit and passes arguments as a list, never through a shell. View calls get a 30 second limit in the host; today's 5 seconds would stop the extension on a slow network.
- The exact `glab` commands and JSON fields are checked against current GitLab documentation and recorded with the version before use.

### Staying trusted

- Main saves, in the app's data folder, the extension's folder, ID and a hash of its manifest and entry file.
- On launch a saved extension loads again if the hash matches. If not, the person is asked again.
- The question says so: **Trust this extension**, with "until you remove it" in place of "until Yokai exits". The Extensions page gets **Remove**.
- Limit: the hash does not cover files the entry imports. A change there runs without a new question, and the trust question says so. Project folders are trusted the same way.

### Screens

The extension draws with blocks, as now. It keeps which request, tab and file are open, per project folder; pressing something is an action, and the screen redraws. Additions, usable by any extension:

| Addition | Used for |
|---|---|
| A list row can be pressed | opening a request or a file |
| A row can show added and removed line counts | changed files |
| A `segments` field can be drawn as tabs | Overview, Changes, Comments |
| `branches` block: source, arrow, target, copy | request header |
| `comment` block: author, time, file, text | Comments |
| A button can carry an `https` link | Open in GitLab |
| A view may name an icon from a fixed set | the branch icon on the pane tab |
| `text` block may be a command to copy | `glab auth login` |

Loading only the open file's diff keeps a request inside the 96 KiB screen limit. A diff over 61,440 bytes shows "This file is too large to show" and the link.

### The extension

`extensions/gitlab`, built only on the public SDK. It reads the folder's remote and branch with `git`, and GitLab with `glab`. GitLab's text (titles, descriptions, comments) is shown as plain text and treated as untrusted data.

A changed branch or new commits show after **Refresh**. Nothing polls.

## Errors

Each setup problem has its own screen with the command to run and **Check again**. A failed or timed out call shows "could not be loaded" with **Try again**, and what `glab` printed is not shown if it could hold a token. More than 200 rows are cut, with a line saying so.

## Testing

A fake `glab` program returns fixed JSON; tests never reach GitLab or read real sign-ins. Cover: each setup state, list splitting and the current branch, large diffs, timeouts, the environment given with and without `programs`, saved trust with a matching and a changed hash, and one Electron test from the pane tab to a diff. The screens are compared with the mock in the app, dark and light, at the narrowest pane width.

## Calls I made

- "For review" means open requests you did not write, not only those naming you as reviewer.
- The list shows open requests only.
- A folder with several GitLab remotes uses `origin`.
- Self-hosted GitLab works if `glab` is signed in to that host.
