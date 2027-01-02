# Data and privacy

Yokai has no account and no server of its own. Your threads and settings stay on your Mac.

## Where things are

Yokai's data folder is `~/Library/Application Support/Yokai`. **Settings → Data and support → Show folder** opens it.

| What | Where |
|---|---|
| Projects with their environments, threads and search | `workbench/workbench.sqlite` |
| Provider settings | `workbench/settings.json` |
| Preferences | `workbench/preferences.json` |
| Addresses and titles of open [browser](browser.md) tabs | `workbench/browser-pages.json` |
| MCP servers, without secrets | `mcp-servers.json` |
| Trusted folders | `trusted-folders.json` |
| Copies of project files, for [Undo](threads.md#undo-what-an-agent-changed) | `workbench/snapshots` |
| Logs | `logs/main.log` |
| Secrets and sign-ins for MCP servers, keys for paired Macs | macOS Keychain |
| Folders for threads with no project | `~/.yokai/threads` |
| Worktrees | `~/.yokai/worktrees` |

Threads are saved as **readable text**: messages, replies, commands, file paths, diffs, tool activity and the terminal output you sent, with its command line. Avoid putting secrets in them. The database is readable only by your account.

Before and after each turn, Yokai copies the thread's files so that the turn can be undone. The copies are compressed, and a file that did not change is kept once. They hold everything Git does not ignore, so a secret in a file that is not in `.gitignore` is copied too. They stay on this Mac, and go when you delete the thread.

## What leaves your Mac

- Messages, attachments and whatever an agent reads go to **that agent's provider**, under your account and its policies.
- After you switch agent, the earlier conversation goes to the new agent's provider only if you choose [Include it](threads.md#switch-agent-or-model).
- Messages and replies of a project's other threads go to an agent's provider when the agent [reads them](threads.md#let-an-agent-read-other-threads), which it does without asking.
- What your project's dev server printed last, when an agent [reads it](browser.md#let-an-agent-use-the-dev-server).
- Thread titles, summaries and commit messages written by an agent are extra requests to the same provider.
- MCP servers receive the arguments of calls you approve.
- Web pages you or an agent open, and pictures you choose to load.
- Checks for a newer Yokai, and its download when you choose **Update**, from GitHub. Turn the checks off with **Check for updates automatically**.
- Checks for agent updates, from each vendor. Turn them off with **Notify me about updates**.
- Your Git remotes, as often as you set, if you turn on [Fetch in the background](settings.md#git-settings).
- GitHub or GitLab, through `gh` or `glab`, when you open the [Pull requests](pull-requests.md) tab, when you open **Settings → Git**, which asks who is signed in, when you open a new thread, which looks for [failed checks](threads.md#pick-up-what-was-left-open), when a reply links to one of the project's requests, and in the background while [a thread's own request](pull-requests.md#follow-a-threads-requests) is open. An agent's draft or review sends the change to that agent's provider.

**Copy diagnostics** holds versions and provider status, with no paths, messages or tokens.

## Export or delete

**Export threads** writes a Markdown file for each thread. **Delete all threads** cannot be undone. Deleting in Yokai does not remove an agent's own history, or `threads.json` and `projects.json` backups from an early version.

## Is an agent contained?

No. Agents run with your account. [Access levels](access-levels.md) decide what they ask about; they are not a sandbox. The full account of protections and limits is in [Security](../internals/security.md).
