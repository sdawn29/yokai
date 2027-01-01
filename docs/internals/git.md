# Git workflow

Status: built on December 17, 2026, except [what is left](#what-is-left). What a person does with it is in [Changes and Git](../user/changes-and-git.md) and [Worktrees](../user/worktrees.md). Mocks: [mocks/changes-redesign.html](../mocks/changes-redesign.html), [mocks/composer-branch.html](../mocks/composer-branch.html).

The **Changes** tab and the composer's **Where it runs** panel let a person review, commit, push, switch branches, undo and open a pull request without leaving Yokai.

## Where it lives

Git is part of the **Changes** tab. The desktop has one layout at every width; a paired phone has a bar of actions over its dock and sheets for the tree and the commit message ([mocks/changes-mobile.html](../mocks/changes-mobile.html)).

- **No repository:** **Last turn** still shows the agent's reported edits and opens by default. **Uncommitted** and **Commits** show **Not a Git repository** with **Initialize Git**, which runs `git init` only when the person clicks it. The branch, **Commit** and **Discard changes** are hidden. Every file then shows as added until the first commit, and the actions that need a remote or a commit are disabled.
- **Several folders:** **Uncommitted** has one section for each folder: the files it includes, its branch, one button for its next step (**Commit**, **Push**, **Pull**, **Publish branch**, **Open pull request** or **Initialize Git**) and a menu of the rest. Each folder commits by itself; there is no commit across repositories. Folders with changes come first, then those with commits to push, and the order holds while the tab is open. A folder name used twice says where each is. **Last turn**, **Commits** and a paired phone show one folder at a time, chosen from a dropdown before the branch. One repository has neither sections nor a dropdown.
- **Several folders, none in Git:** **Uncommitted** and **Commits** show **No Git repositories** and list each folder with its own **Initialize Git**. There is no button to initialize them all. The composer shows no branch, and its panel lists the folders.
- **Composer:** the button for where a thread runs names the branch when every repository is on the same one, or the number of folders (**4 folders**) when they differ. Its panel lists the folders, each with its branch and changed count, leading to that repository's branches, or **Initialize Git**. While an agent runs the panel still opens but nothing is switched. With **New worktree** chosen, and in a thread that runs in one, a folder without a copy is marked **Edited in place**; before the first message the status line names those folders too. A worktree goes by its name. Folders inside one repository share a row. Mocks: [mocks/composer-one.html](../mocks/composer-one.html), [mocks/project-folders.html](../mocks/project-folders.html).
- **Heading:** the branch and how far it is ahead or behind, and one button for the next step (**Commit**, **Push**, **Pull**, **Continue**, **Open pull request**). Every other action (fetch, pull, push, open pull request, stash, apply stash, commit to a new branch, commit and push) is an icon button beside it, shown when it applies. On a tree with uncommitted files, **Apply latest stash** is in the three-dot menu.
- **Files:** an accordion, each row with a checkbox that includes the file in the commit. All files start included except new files nothing tracks yet, which `includeNewFiles` includes too.
- **Compared with main:** only in a thread that runs in a worktree. It shows all the thread's work since it left the branch it started from, and opens by default once everything is committed. See [Finishing a worktree](#finishing-a-worktree).
- **Commits:** an accordion too. Opening a commit shows the files it changed, for a merge against its first parent, and only those in the workspace's folders. Its menu copies the hash and undoes or reverts it.
- **File tree:** on the right, beside the files or over them in a narrow pane. Folders nest and collapse, and a folder holding only one folder shares its row. A filter box matches anywhere in the path; / focuses it, Enter opens the first match and Escape clears it.
- **Read marks:** opening a file marks it read until its diff changes.
- **Commit:** the button opens the message under the heading, with **Cancel** and **Commit**.
- **Keys**, only while the tab has focus and never while typing: J and K move between files, X includes or excludes, C writes the message, T shows the tree.

An empty message asks the thread's agent to write one, and **Write the message now** puts it in the box to read or change first. What the agent is asked can be changed in **Settings → Git → Commit messages**. With no thread, the message is required.

There is no staging area. Each changed file has a checkbox, and **Commit** records the checked files as they are on disk. A file that was partly staged elsewhere is marked, because committing it includes all of it.

## Git used

| What the person does | Git used |
|---|---|
| Initialize, commit | `init`, `add`, `commit -- <paths>`, `switch --create` |
| Sync | `fetch --all --prune`, `pull` with `--ff-only`, `--rebase` or `--no-rebase`, `push` |
| Branches | `switch`, `stash push`, `stash pop` |
| Undo and history | `restore`, `rm --cached`, `reset --soft`, `log`, `diff-tree`, `revert` |
| Merge a worktree | `merge` in the worktree, then `merge --ff-only` in the project folder or `update-ref`; `commit-tree` to squash |
| Remove or restore a worktree | `worktree remove`, `branch -d`, `worktree add` |
| Conflicts | `add`, `commit --no-edit`, `rebase --continue`, `merge --abort`, `rebase --abort` |
| Pull request | none: the host's compare page opens in the browser |
| **Pull requests** tab | `fetch` of a request's commits or the target branch, `push` of one branch |

Reading, reviewing and creating requests on GitHub and GitLab is the work of the [Git providers](git-providers.md).

## Finishing a worktree

Mock: [mocks/worktree-finish.html](../mocks/worktree-finish.html).

- **Merge into main** is the next step once a worktree's files are committed. It opens a form under the heading (a sheet on a phone): **Keep commits** or **Squash**, a message when squashing, and **Remove worktree after merging**, which starts on. With the message empty, the thread's agent writes it from all of the thread's work.
- If main has moved, it is merged into the worktree first. A conflict is therefore resolved in the worktree, and main does not change until the result is ready. Main then only moves forward; nothing is forced.
- If the project folder has uncommitted edits that the merge would overwrite, nothing is written and the files are named, with **Open project changes**. What was typed in the form is kept.
- With several folders each copy is merged by itself, into the branch it came from. The worktree is removed after the last one.
- **Remove worktree** is also in the thread's menu and the Changes menu. It first says which commits are not in main, what happens to the branch and which ignored files are deleted. It is refused while files are uncommitted, commits are on no branch, or an agent runs there.
- After removal the thread stays and can be read, but takes no messages. **Restore worktree** makes the checkout again, from its branch, or from main if the branch was merged and deleted, and readies it with the project's environment.
- Deleting a thread shows the same facts. A thread that has a worktree always asks, even with **Confirm before deleting a thread** off.

## What is left

- A worktree branch that was squash-merged on a host such as GitHub is not seen as merged, so it stays when its worktree is removed.
- Restoring a worktree puts it back in the same folder, because agents find their sessions by folder. This was tested with stand-ins, not with each real agent.
- Moving a thread to another Mac carries the work of its first folder's repository only; other copies stay where they are.
- Deleting a branch.
- Asking the agent to resolve a conflict. **Resolve** opens the first conflicted file in **Files**.
- A button that cancels a running fetch, pull or push. They stop after two minutes.

## Rules

**Who can act.** Only the person, from the window. No Git action is offered to agents. Agents keep running their own Git commands under their access level.

**Folder trust.** Committing, switching and pulling run the repository's hooks and filters, so every write needs the folder to be trusted. Reading stays as hardened as today.

**Credentials.** Yokai uses the person's own credential helper and SSH agent and stores nothing. Git never prompts (`GIT_TERMINAL_PROMPT=0`). A failed sign-in shows the command to run in the Terminal tab.

**Running turns.** Commit is allowed, with a warning that the agent may still be editing. Switch, pull, discard, stash and undo are blocked until turns in that folder end.

**Losing work.**
- Removing a worktree never deletes uncommitted files or a branch with unmerged commits. Ignored files are deleted, and are named first.
- Discard asks first and names the file. A file Git has no copy of goes to the Trash first, and only then does Git forget it.
- Undo is offered only for a commit that has not been pushed, and keeps the changes.
- Force push and `reset --hard` are not offered.

**Undoing a turn** is separate from all of this. It works on copies in a store of Yokai's own and never writes to the person's repository. See [Architecture](architecture.md#undoing-a-turn).

## Design

- `apps/desktop/src/projects/workspace-git.ts` runs Git in the service. `workspace-changes.ts` stays read-only.
- Each action is a typed, validated IPC call. The renderer sends a repository, file paths and names, never Git arguments.
- Paths must sit inside the repository and one of the workspace's folders, follow `--` and are read literally. Branch names pass `git check-ref-format`.
- One write runs per repository at a time.
- A finished action answers `done`, `rejected`, `sign-in`, `conflict`, `dirty` or `failed`, with what Git or a hook printed. Diverged branches are read from the repository, and the person picks rebase or merge each time unless `divergedPull` says which.
- An agent-written commit message sends the diff of the checked files to the thread's provider, only when you commit with the message empty or choose **Write the message now**. For a squash it sends the diff of all the thread's commits.
- **Defaults** come from the preferences (**Settings → Git**): the renderer starts forms and picks modes from them, and the service reads `branchPrefix` and `fetchMinutes`. A prefix passes `isBranchPrefix` in the contract. When a branch already has the name of one of the prefix's folders, its slashes become dashes, as Git cannot hold both.
- **Background fetch** (`fetchDue`) is asked for each minute by the open thread and decided in the service: off by default, only folders already trusted, without asking, once per interval for all checkouts of a repository, and one at a time. It takes no write lock; an action the person starts stops it and goes first. Threads on a paired Mac are not fetched.
- `git-setup.ts` reads Git's version, path, `user.name` and `user.email` from the home folder for Settings. It writes no Git configuration.
- Tests use temporary repositories and a local bare remote. No network.

## Branch selector in the composer

- In a new thread the button above the message box lists the branches, or the folders first when there are several. In a started thread they are under each folder in the composer's **Where it runs** panel. A folder outside Git offers **Initialize Git** instead. On a phone the branch is in the Workspace header.
- It opens a search list of local and remote branches. Typing a new name offers to create it from the current branch.
- Switching with uncommitted changes asks: **Bring changes**, **Stash and switch** or **Cancel**, unless `branchSwitch` answers it.
- It is disabled while an agent runs in the folder. A branch checked out in another worktree cannot be picked.
- With several repositories on different branches the button counts the folders, and each folder in the panel leads to its own branches.
- A detached HEAD shows the short hash and **detached**.
