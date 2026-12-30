# Settings

Open Settings with Cmd+comma. **Search settings** at the top (press `/`) finds any option, and you can change it in the results. Changes are saved at once. A changed value has a reset button beside its name.

## App

**General**

- **Open on launch**: the last thread or a new draft.
- **A message sent during a turn**: Steer or Queue.
- **Keep computer awake** while an agent works. Confirm before quitting while turns run.
- **Notifications**: when a turn ends or an agent needs an answer (only when unfocused, always or never), a sound, the Dock badge and a test.
- **Thread titles**: written by the agent, or the first words of your message.
- **Confirm before deleting a thread**.

**Appearance**: see [Appearance and themes](appearance.md). **Shortcuts**: see [Keyboard shortcuts](keybindings.md).

## Agents

- **Providers**: [install, sign in, update and turn off agents](providers.md).
- **Tools**: [MCP servers](mcp-servers.md), and whether agents get their tools.
- **New threads**: the agent, project, Plan mode, and the model and effort of each agent.
- **Permissions**: the default [access level](access-levels.md), when approvals expire, and [trusted folders](projects.md#trust-a-folder).
- **Instructions**: a reply style, your own instructions (up to 4,000 characters) and the commit message prompt.

## Workspace

- **Projects**: one project's folders, its [environment](projects.md#set-up-an-environment) (setup script, files to copy and actions), overrides, and removing it.
- **Editor and terminal**: the editor files open in, line wrapping, and the terminal's font size, scrollback (5,000 to 50,000 lines) and cursor.

## System

- **Devices**: [phones](devices.md) and [other Macs](machines.md).
- **Data and support**: Yokai's version and [its updates](install.md#update-yokai), show the data folder, export threads, diagnostics and logs. At the end, **Reset all settings** keeps threads, projects, provider setup and tokens, and **Delete all threads** cannot be undone.

## Where settings are kept

Most are in `workbench/preferences.json` and `workbench/settings.json` in [Yokai's data folder](data-and-privacy.md#where-things-are). Layout and shortcuts are saved on each device.
