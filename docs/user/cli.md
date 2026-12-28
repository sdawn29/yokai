# Background service and the yokai command

Yokai can run without its window, so phones and other Macs can reach it. macOS only.

After installing and building, quit the desktop app and run:

```bash
pnpm yokai install
```

```bash
pnpm yokai pair
```

It starts when you log in and keeps the Mac from sleeping. It uses the same data as the desktop app, so **only one of them runs at a time**.

## Commands

| Command | Does |
|---|---|
| `pnpm yokai install` | Run in the background, starting when you log in |
| `pnpm yokai uninstall` | Stop it. Threads and paired devices are kept |
| `pnpm yokai status` | Show whether it runs and where devices connect |
| `pnpm yokai pair` | Show a code for a phone and a link for another Mac |
| `pnpm yokai devices` | List paired devices |
| `pnpm yokai devices remove <n>` | Remove one |
| `pnpm yokai remote off` | Stop accepting connections |
| `pnpm yokai token server:VARIABLE` | Save an [MCP server's](mcp-servers.md) secret |

Run the commands from the Yokai folder. Run `install` again after moving the folder or changing your `PATH`.

## A Mac with no screen

Sign agents in from a thread's [terminal](terminal.md), for example with `claude auth login`. Save MCP secrets with `yokai token`.

This has not been tried on a Mac without a screen yet, and the service may not be able to read an agent's saved sign-in. The [browser](browser.md) needs the desktop app.
