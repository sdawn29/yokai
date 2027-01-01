# Worktrees

A worktree gives a thread its own copy of the project on its own branch. Several agents can then work on one project without changing each other's files, or yours.

## Start one

Before the first message, choose **New worktree** where the thread runs. To start there every time, set **Settings → New threads → Run in**. The project needs a Git repository with at least one commit.

- Every repository in the project is copied, on one branch named `yokai/` and a few words of your message. Change `yokai/` in **Settings → Git → Branch prefix**.
- Copies live in `~/.yokai/worktrees`.
- They start from the current **commit**. Uncommitted and ignored files, such as `.env` and `node_modules`, stay behind, unless the project's environment brings them.
- A folder outside Git is marked **Edited in place**: the agent works on the original.

The agent, Files, Changes and the terminal all use the copy.

## Install dependencies and copy .env

Set up the project's [environment](projects.md#set-up-an-environment) once, and every new worktree gets the files you list and then runs your setup script. The agent starts when it is done. **Cancel** stops it. If it fails or is cancelled, the worktree is removed and your message stays in the box.

## Run its dev server

Each worktree can run the project's [dev server](browser.md#run-the-projects-dev-server) beside the others, on a free port it gets in `$PORT`.

## Merge the work

1. Commit in the **Changes** tab.
2. Choose **Merge into main** (or the branch it started from).
3. Pick **Keep commits** or **Squash**, and whether to remove the worktree afterwards. **Settings → Git → Worktrees** sets what is picked first.

If main has moved, it is merged into the worktree first, so conflicts are solved there and main changes only when the result is ready. If your project folder has uncommitted edits the merge would overwrite, nothing is written and the files are named.

You can also push the branch and open a pull request.

## Remove or restore

**Remove worktree** is in the thread's menu. It first says which commits are not merged and which ignored files will be deleted. It is refused while files are uncommitted, commits are on no branch, or an agent is running there.

The thread stays readable but takes no messages. **Restore worktree** makes the copy again, copies the environment's files and runs its setup script. If that fails, the worktree stays removed. A thread moved from another Mac does not run the script when it arrives.

Deleting a thread also removes its worktree, unless it has uncommitted changes. An unmerged branch is always kept. A fork shares its source's worktree.

A branch that was squash-merged on a host such as GitHub is not recognised as merged, so it stays when the worktree is removed.
