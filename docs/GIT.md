# Git workflow

Status: built on December 17, 2026, except [what is left](#what-is-left). Mocks: [mocks/changes-redesign.html](mocks/changes-redesign.html), [mocks/composer-branch.html](mocks/composer-branch.html).

The **Changes** tab and the branch chip in the composer let a person review, commit, push, switch branches, undo and open a pull request without leaving Yokai.

## Where it lives

Git is part of the **Changes** tab. The desktop has one layout at every width; a paired phone has a bar of actions over its dock and sheets for the tree and the commit message ([mocks/changes-mobile.html](mocks/changes-mobile.html)).

- **No repository:** **Last turn** still shows the agent's reported edits and opens by default. **Uncommitted** and **Commits** show **Not a Git repository** with **Initialize Git**, which runs `git init` only when the person clicks it. The branch, **Commit** and **Discard changes** are hidden. Every file then shows as added until the first commit, and the actions that need a remote or a commit are disabled.
- **Several folders:** with more than one repository, a folder dropdown in **Changes** sits before the branch, naming each folder's branch and change count. Diffs, commit, push and branch switching apply to the chosen one. There is no commit across repositories. Folders without Git are listed and offer **Initialize Git**. One repository needs no dropdown.
- **Several folders, none in Git:** **Uncommitted** and **Commits** show **No Git repositories** and list each folder with its own **Initialize Git**. There is no button to initialize them all. The composer shows no branch chip, only its folder row.
- **Composer:** with several repositories or folders, a row at the top of the message box replaces the branch chip. Each repository or non-Git folder has a chip with its name, branch and uncommitted count, opening that repository's branches, or **Initialize Git**. The first is where the agent starts. With **New worktree** chosen the chips read **Copied** or **In place** and a caution line says that only the first folder's repository is copied. Folders inside one repository share a chip. Mock: [mocks/composer-folders.html](mocks/composer-folders.html), option B.
- **Heading:** the branch and how far it is ahead or behind, and one button for the next step (**Commit**, **Push**, **Pull**, **Continue**, **Open pull request**). Every other action (fetch, pull, push, open pull request, stash, apply stash, commit to a new branch, commit and push) is an icon button beside it, shown when it applies. On a tree with uncommitted files, **Apply latest stash** is in the three-dot menu.
- **Files:** an accordion, each row with a checkbox that includes the file in the commit. All files start included except new files nothing tracks yet.
- **Commits:** an accordion too. Opening a commit shows the files it changed, for a merge against its first parent, and only those in the workspace's folders. Its menu copies the hash and undoes or reverts it.
- **File tree:** on the right, beside the files or over them in a narrow pane. Folders nest and collapse, and a folder holding only one folder shares its row. A filter box matches anywhere in the path; / focuses it, Enter opens the first match and Escape clears it.
- **Read marks:** opening a file marks it read until its diff changes.
- **Commit:** the button opens the message under the heading, with **Cancel** and **Commit**.
- **Keys**, only while the tab has focus and never while typing: J and K move between files, X includes or excludes, C writes the message, T shows the tree.

An empty message asks the thread's agent to write one, and **Write message** puts it in the box to read or change first. What the agent is asked can be changed in **Settings → Instructions → Commit message prompt**. With no thread, the message is required.

There is no staging area. Each changed file has a checkbox, and **Commit** records the checked files as they are on disk. A file that was partly staged elsewhere is marked, because committing it includes all of it.

## Git used

| What the person does | Git used |
|---|---|
| Initialize, commit | `init`, `add`, `commit -- <paths>`, `switch --create` |
| Sync | `fetch --all --prune`, `pull` with `--ff-only`, `--rebase` or `--no-rebase`, `push` |
| Branches | `switch`, `stash push`, `stash pop` |
| Undo and history | `restore`, `rm --cached`, `reset --soft`, `log`, `diff-tree`, `revert` |
| Conflicts | `add`, `commit --no-edit`, `rebase --continue`, `merge --abort`, `rebase --abort` |
| Pull request | none: the host's compare page opens in the browser |

Creating a pull request from inside Yokai belongs in the GitHub and GitLab extensions, and needs a write capability in the SDK that does not exist yet.

## What is left

- Worktrees: starting a thread in its own worktree and branch.
- Deleting a branch.
- Asking the agent to resolve a conflict. **Resolve** opens the first conflicted file in **Files**.
- A button that cancels a running fetch, pull or push. They stop after two minutes.

## Rules

**Who can act.** Only the person, from the window. No Git action is offered to agents or extensions. Agents keep running their own Git commands under their access level.

**Folder trust.** Committing, switching and pulling run the repository's hooks and filters, so every write needs the folder to be trusted. Reading stays as hardened as today.

**Credentials.** Yokai uses the person's own credential helper and SSH agent and stores nothing. Git never prompts (`GIT_TERMINAL_PROMPT=0`). A failed sign-in shows the command to run in the Terminal tab.

**Running turns.** Commit is allowed, with a warning that the agent may still be editing. Switch, pull, discard, stash and undo are blocked until turns in that folder end.

**Losing work.**
- Discard asks first and names the file. A file Git has no copy of goes to the Trash first, and only then does Git forget it.
- Undo is offered only for a commit that has not been pushed, and keeps the changes.
- Force push and `reset --hard` are not offered.

## Design

- `apps/desktop/src/projects/workspace-git.ts` runs Git in the service. `workspace-changes.ts` stays read-only.
- Each action is a typed, validated IPC call. The renderer sends a repository, file paths and names, never Git arguments.
- Paths must sit inside the repository and one of the workspace's folders, follow `--` and are read literally. Branch names pass `git check-ref-format`.
- One write runs per repository at a time.
- A finished action answers `done`, `rejected`, `sign-in`, `conflict`, `dirty` or `failed`, with what Git or a hook printed. Diverged branches are read from the repository, and the person picks rebase or merge each time.
- An agent-written commit message sends the diff of the checked files to the thread's provider, only when you commit with the message empty.
- Tests use temporary repositories and a local bare remote. No network.

## Branch selector in the composer

- A branch chip follows **Project** under the message box. It is hidden with no project or outside a Git folder.
- It opens a search list of local and remote branches. Typing a new name offers to create it from the current branch.
- Switching with uncommitted changes asks: **Bring changes**, **Stash and switch** or **Cancel**.
- It is disabled while an agent runs in the folder. A branch checked out in another worktree cannot be picked.
- With several repositories the chip reads, for example, **2 repositories**. It lists the folders first, then the chosen folder's branches.
- A detached HEAD shows the short hash and **detached**.
