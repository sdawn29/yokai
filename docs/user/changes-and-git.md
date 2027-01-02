# Changes and Git

The **Changes** tab (Cmd+Shift+D) reviews what changed and does everyday Git work. Yokai uses the Git installed on your Mac, with your own configuration, hooks and sign-in.

## Choose what to review

| Source | Shows |
|---|---|
| **Uncommitted** | Everything that differs from the last commit, including new files |
| **Last turn** | What the agent reported changing in its latest turn |
| **Commits** | Recent commits and their files |
| **Compared with main** | All work in a [worktree](worktrees.md) since it left its branch |

A file is **Unread** until you open it, and again when its diff changes. Switch between **Unified** and **Side by side** in the menu.

With the tab focused: J and K move between files, X includes or excludes one, C writes the commit message, T shows the file tree and / filters it.

## Commit

There is no staging area. Tick the files to include and choose **Commit**; they are recorded as they are on disk. New files start unticked, unless you turn on **Include new files** in **Settings → Git**. With **Push after committing** on, the button is **Commit and push**, and **Commit without pushing** is beside it.

Leave the message empty and the thread's agent writes it from the ticked files. **Write the message now** puts it in the box to read first. Change what it is asked in **Settings → Git → Commit messages**.

You can commit while an agent is working, with a warning that it may still be editing.

## Push, pull and branches

The heading offers the next step: **Commit**, **Push**, **Pull**, **Publish branch**, **Continue** or **Open pull request**. The chevron beside it holds the rest, such as fetch and stash.

- **Open pull request** opens your Git host's page in the browser. To create one inside Yokai, on GitHub or GitLab, use the [Pull requests tab](pull-requests.md#create-a-pull-request).
- If branches have diverged, Yokai asks whether to rebase or merge, or does what you chose in **Settings → Git**.
- Switch or create a branch from the picker above the message box or in the heading. With uncommitted changes it asks to bring them or stash them, unless you chose one in **Settings → Git**.
- To see new commits without pressing **Fetch**, turn on [Fetch in the background](settings.md#git-settings).
- Switching, pulling, discarding, stashing and undoing wait until agents in that folder finish.

If a sign-in fails, Yokai shows the command to run in the [terminal](terminal.md). It never stores Git credentials.

## Undo

To put back what an agent changed in a turn, use [Undo on its reply](threads.md#undo-what-an-agent-changed). The actions here are Git's own:

- **Discard changes** asks first. A file Git has no copy of goes to the Trash.
- **Undo commit** is offered only before you push, and keeps the changes.
- **Revert** makes a new commit that reverses one.
- Force push and `reset --hard` are not offered.

## Conflicts

Conflicted files are marked. **Resolve** opens the first one in **Files**; fix it in your editor or ask the agent, then **Continue** or abort.

## Several folders, or no Git

Each repository in a project has its own section, branch and buttons, and commits by itself. Its heading stays on one line: in a narrow pane the branch and the next step show only their icons, and pointing at one names it. A folder without Git offers **Initialize Git**. Until then, **Last turn** still shows the agent's reported edits.

## Who can use these buttons

Only you. No Git action is offered to agents. They run their own Git commands under the thread's [access level](access-levels.md).
