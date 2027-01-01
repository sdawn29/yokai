# Settings

Open Settings with Cmd+comma. **Search settings** at the top (press `/`) finds any option, and you can change it in the results. Changes are saved at once. A changed value has a reset button beside its name.

## App

**General**

- **Open on launch**: the last thread or a new draft.
- **A message sent during a turn**: Steer or Queue.
- **Keep computer awake** while an agent works. Confirm before quitting while turns run.
- **Notifications**: **Do not disturb**, which holds notifications, sounds and the sidebar's alerts on this device; then when a turn ends or an agent needs an answer (only when unfocused, always or never), a sound, the Dock badge and a test.
- **Thread titles**: written by the agent, or the first words of your message.
- **Confirm before deleting a thread**.

**Appearance** (theme, fonts, sidebar) and **Conversation** (text size, width, message times, activity, diffs): see [Appearance and themes](appearance.md). **Shortcuts**: see [Keyboard shortcuts](keybindings.md).

## Agents

- **Providers**: [install, sign in, update and turn off agents](providers.md).
- **Tools**: [MCP servers](mcp-servers.md), and whether agents get their tools.
- **New threads**: the agent, project, Plan mode, whether they run in Local or a [new worktree](worktrees.md), and the model and effort of each agent.
- **Permissions**: the default [access level](access-levels.md), when approvals expire, and [trusted folders](projects.md#trust-a-folder).
- **Instructions**: a reply style and your own instructions (up to 4,000 characters).

## Workspace

- **Projects**: one project's folders, its [environment](projects.md#set-up-an-environment) (setup script, files to copy and actions), overrides, and removing it.
- **Git**: see [below](#git-settings).
- **Editor and terminal**: the editor files open in; line wrapping, line numbers and tab width (2, 4 or 8) in previews; and the terminal's font size, scrollback (5,000 to 50,000 lines), cursor shape and blink, **Copy on select** and **Use Option as Meta**.

## Git settings

**Settings → Git** sets what the buttons in **Changes** and **Pull requests** do. Your own Git configuration still applies, and Yokai never changes it.

| Section | What you can set |
|---|---|
| **On this Mac** | Nothing: it shows which Git runs, and the name and email your commits get. Change those with `git config` |
| **Branches** | **Branch prefix** for new worktrees (`yokai/` at first, up to 40 characters, or empty); what happens when you switch with uncommitted changes, and when you pull a diverged branch (both ask at first); **Fetch in the background** |
| **Commits** | Whether **Changes** opens on **Uncommitted** or **Last turn**, whether new files start ticked, and whether a commit is also pushed |
| **Commit messages** | What the agent is asked when it writes one |
| **Worktrees** | What the merge form starts with: keep commits or squash, and whether the worktree is removed |
| **Pull requests** | What the create and merge forms start with: draft, who writes the text, merge method, and whether the branch on the host is deleted |
| **Pull request text** | What the agent is asked when it writes a title and description |
| **Accounts** | Nothing: it shows who is signed in to github.com and gitlab.com through `gh` and `glab`, or the command to run |

### Fetch automatically

**Fetch in the background** is off until you choose 5 minutes, 15 minutes or an hour. It then fetches automatically for the thread you have open, only in folders you [trust](projects.md#trust-a-folder), and never pulls. A failure is not shown. It uses your own sign-in, so an SSH agent that asks for Touch ID may ask when it runs. A thread on a [paired Mac](machines.md) is not fetched.

## System

- **Devices**: [phones](devices.md) and [other Macs](machines.md).
- **Data and support**: Yokai's version and [its updates](install.md#update-yokai), show the data folder, export threads, diagnostics and logs. At the end, **Reset all settings** keeps threads, projects, provider setup and tokens, and **Delete all threads** cannot be undone.

## Where settings are kept

Most are in `workbench/preferences.json` and `workbench/settings.json` in [Yokai's data folder](data-and-privacy.md#where-things-are). Layout, diff layout and shortcuts are saved on each device. Fonts are chosen from those on the device you are using; where one is not installed, the system font is used.
