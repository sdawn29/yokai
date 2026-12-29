# Background service and the yokai command

Yokai can run without its window, so phones and other Macs can reach it. macOS only.

## Get the command

The command is inside the app. With Yokai in **Applications**, link it once:

```bash
sudo mkdir -p /usr/local/bin && sudo ln -sf /Applications/Yokai.app/Contents/Resources/bin/yokai /usr/local/bin/yokai
```

From the source folder, build and write `pnpm yokai` in place of `yokai`. In [Yokai Nightly](install.md#try-yokai-nightly) the command is `yokai-nightly`, and it runs a background service of its own.

## Start it

Quit the desktop app and run:

```bash
yokai install
```

```bash
yokai pair
```

It starts when you log in and keeps the Mac from sleeping. It uses the same data as the desktop app, so **only one of them runs at a time**.

## Commands

| Command | Does |
|---|---|
| `yokai install` | Run in the background, starting when you log in |
| `yokai uninstall` | Stop it. Threads and paired devices are kept |
| `yokai status` | Show whether it runs and where devices connect |
| `yokai pair` | Show a code for a phone and a link for another Mac |
| `yokai devices` | List paired devices |
| `yokai devices remove <n>` | Remove one |
| `yokai remote off` | Stop accepting connections |
| `yokai token server:VARIABLE` | Save an [MCP server's](mcp-servers.md) secret |

Run `install` again after moving or replacing Yokai, or changing your `PATH`.

## A Mac with no screen

Sign agents in from a thread's [terminal](terminal.md), for example with `claude auth login`. Save MCP secrets with `yokai token`.

This has not been tried on a Mac without a screen yet, and the service may not be able to read an agent's saved sign-in. The [browser](browser.md) needs the desktop app.
