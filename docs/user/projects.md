# Projects

A project is a name for one or more folders on your Mac. Threads in it work in those folders, and share its settings.

## Add a project

1. Choose the folder button beside **Projects** in the sidebar, or press Cmd+Shift+N.
2. Enter a name and choose **Add folders**. You can add up to 16, from different places.
3. Choose **Create project**.

Click a project's name to open or close its threads. Hover over it for its folders, its thread count and a link to its **overview**, which shows each folder's branch and changed files.

## Change its folders

On the overview, **Add folders** adds more, and each row's menu has **Make primary** and **Remove from project**. The primary folder comes first and is where agents and the terminal start. The last folder cannot be removed. Nothing on disk is touched.

New threads use the changed list. A thread that has started keeps the folders it started with.

## Remove a project

Use **Settings → Projects**. Its threads move to **No project** and cannot reconnect to their agent's saved session; they continue from the transcript. Files stay on disk.

## Work without a project

Choose **No project** for a new thread. The agent works in a new, empty folder under `~/.yokai/threads`, without a trust question. Files, Changes and the terminal use that folder too. Deleting the thread removes the folder only if it is empty.

To work in a folder you already have, add it as a project.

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
