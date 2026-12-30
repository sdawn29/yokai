# Projects

A project is a name for one or more folders on your Mac. Threads in it work in those folders, and share its settings.

## Add a project

1. Choose the folder button beside **Projects** in the sidebar, or press Cmd+Shift+N.
2. Choose **Choose folders**. You can add up to 16, from different places, then or later with **Add folders**. To start in a new, empty folder, choose **New Folder** in the macOS folder window, name it, then choose **Add folders**.
3. Change the **Name** if you like. It starts as the first folder's name. With several folders, **Make primary** in a folder's menu chooses where agents and the terminal start.
4. Add an [environment](#set-up-an-environment) if the project needs one. It is optional and can be changed later.
5. Choose **Create project**.

Click a project's name to open or close its threads. Hover over it for its folders, its thread count and a link to its **overview**, which shows each folder's branch and changed files.

## Change its folders

On the overview, **Add folders** adds more, including a folder you create there with **New Folder**, and each row's menu has **Make primary** and **Remove from project**. The primary folder comes first and is where agents and the terminal start. The last folder cannot be removed. Changing the list does not touch the folders on disk.

On a [paired phone or browser](devices.md) you can choose only folders that already exist on your Mac.

New threads use the changed list. A thread that has started keeps the folders it started with.

## Set up an environment

An environment readies the project's [worktrees](worktrees.md) and keeps the commands you run often. Set it in **New project**, or later in **Settings → Projects**, where each field is saved as you leave it. All four parts are optional:

| Part | What it does |
|---|---|
| **Dev server** | The command that starts the project, such as `pnpm dev`, run from the [browser](browser.md#run-the-projects-dev-server) |
| **Setup script** | Shell commands that run in each new worktree before the agent starts, such as `pnpm install`. The first command that fails stops it |
| **Files to copy** | Files that Git ignores, such as `.env`, copied from your project folder into each new worktree. Separate several with commas |
| **Actions** | Up to 16 named commands, such as running the tests. Run one from the play button at the top of a thread |

- The setup script and the copied files apply only to worktrees, and the dev server gets a port in `$PORT` only there. A thread that runs in **Local** uses your folder as it is.
- With several folders, the script runs once, in the primary folder. Files are looked for in every folder, and a missing one is skipped.
- List files, not folders, by their path from the project folder. Up to 32 can be copied. A file the worktree already has is not replaced.
- The script runs with `sh`, with your login shell's `PATH`, and cannot ask you anything. It may take up to 15 minutes.
- An action opens a new [terminal](terminal.md) in the thread's folder and runs at once. The button is not shown on a phone.
- The environment is saved in Yokai on this Mac, not in the repository. Do not write secrets in it: keep them in a file such as `.env` and copy that.

## Remove a project

Use **Settings → Projects**. Its threads move to **No project** and cannot reconnect to their agent's saved session; they continue from the transcript. Files stay on disk.

## Work without a project

Choose **No project** for a new thread. The agent works in a new, empty folder under `~/.yokai/threads`, without a trust question. Files, Changes and the terminal use that folder too. Deleting the thread removes the folder only if it is empty.

To work in a folder you already have, or a new one you name yourself, [add it as a project](#add-a-project).

## Trust a folder

The first time an agent or a Git action is about to run in a folder, Yokai asks whether to trust it. The question lists what the folder can run: hooks, MCP servers, allow rules and Git hooks. Open a row to read the commands.

- One answer covers every agent, and is remembered for that exact folder.
- Trusting lets the folder's own agent settings, hooks and MCP servers run with your account. Trust only folders whose contents you trust.
- The list helps you decide. It does not include everything, such as plugins, skills and instructions.
- **Cancel** starts nothing and keeps your draft.

To withdraw trust, choose **Revoke** in **Settings → Permissions → Trusted folders**. Turns running there stop. Grok Build and Cursor also keep their own record of trusted folders, so remove it there too.

## Settings for one project

**Settings → Projects** can override the agent, access level and Plan mode that the project's new threads start with.

## Project skills

Put a skill at `.agents/skills/<name>/SKILL.md` in a project folder and it appears in the `/` menu. See [Skills](composer.md#skills).
