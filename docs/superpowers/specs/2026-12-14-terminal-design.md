# Terminal: design

## Intent

Run your own commands beside a thread, as in Claude Code desktop and Codex, without leaving Yokai: start a dev server, run tests, or use git while you review what the agent did.

## Goals

- A **Terminal** tab in Home's right pane, next to **Changes** and **Files**.
- A real interactive shell, so prompts, colors, Ctrl+C and full-screen programs such as `vim` work.
- Each thread has its own terminals, opened in the thread's working folder.
- Shells keep running while you read another thread or close the pane.

## Not in this slice

- Agent access. The agent cannot read or type into a terminal. That is the next slice, with its own permission rule.
- Terminals in a new-thread draft, a project page or the web preview.
- Restoring a shell or its output after quitting Yokai.
- Split views, search in output, clickable links, renaming tabs and a choice of shell.

## Approaches

Placement, chosen by you:

| Option | Trade-off |
| --- | --- |
| **Right pane tab** (chosen) | Reuses the pane's tabs, menu, shortcuts and full view. The terminal and the diff are not visible together. |
| Bottom panel | Visible beside the diff, but needs a new resizable panel. |

Where the shell runs:

| Option | Trade-off |
| --- | --- |
| **Electron main** (my pick) | Least code, and reuses the existing checked IPC. A crash in the native module takes the app down. |
| Separate utility process | Isolates that crash, at the cost of a second message protocol. Worth doing if crashes show up. |

## Behavior

- **Opening:** choose **Terminal** in the empty pane or from **+**, or press Cmd+J (Ctrl+J), which you can change in **Settings / Shortcuts**. The shortcut opens the pane on a terminal and moves focus into it.
- **Several:** each choice of **Terminal** from **+** opens another, up to four in a thread. Tabs read **Terminal**, **Terminal 2** and so on.
- **Folder:** the project's first folder, or the standalone thread's workspace. A thread with neither says so instead of opening a shell.
- **Shell:** your login shell (`$SHELL -l`; PowerShell on Windows) with your environment, minus Electron's and Yokai's own variables.
- **Closing a tab** ends its shell. If a program other than the shell is running, Yokai asks first and defaults to Cancel.
- **Exit:** when the shell exits, the tab keeps its output and offers **Restart**.
- **Ending:** deleting a thread or quitting Yokai ends its shells.
- **Restart of the app:** the tabs come back with fresh shells.
- **Keys:** a focused terminal receives what you type, including Escape and Tab. Cmd shortcuts still work on macOS. On Windows and Linux, Ctrl keys go to the shell, except the terminal shortcut. That shortcut also moves focus back to the composer, so the keyboard is never trapped.
- **Look:** the canvas color, 12 px monospace and the Catppuccin Mocha colors already used for code.

## How it fits

- **Main** owns the shells. It keeps the last 256 KB of each one's output, so a tab can redraw after you switch threads or reload.
- **Contract:** operations to open, write, resize and close a terminal, each with a Zod schema and size limit, plus one output event with a sequence number.
- **Renderer:** draws with xterm.js. It names a thread and a terminal slot. It never names a program, a folder or an environment variable.
- **Pane state:** `terminal` to `terminal-4` join the saved pane tabs.

## Security

This is a deliberate change to a current rule: the window will be able to send keystrokes to a shell, so code that took over the window could run commands as you. The limits:

- Only the Yokai window's main frame can call the operations, checked as for every other call.
- Main decides the program and folder from its own records.
- Output is drawn as text. Terminal escape codes cannot write to the clipboard or open links.
- Output is never saved to disk, logged or sent to a model.

`docs/SECURITY.md` records this.

## Dependencies and risks

- `node-pty` 1.1.0 runs the shell. It is a native module, so pnpm must be allowed to build it, and it has to load under Electron 45. Only macOS can be verified here.
- `@xterm/xterm` 6.0.0 and `@xterm/addon-fit` 0.11.0 draw it.
- **Content security policy:** the window allows only its own stylesheet files, and xterm.js adds styles while running. I will test this first. If it needs the style rule loosened, I will stop and ask you.

## Testing

- Service tests with a fake shell: limits, output buffer, closing, thread deletion and quit.
- Contract tests: bad and oversized requests are rejected.
- One desktop test with a real `sh` in a temporary folder: run a command, switch threads, come back, close the tab.
- Lint, typecheck and the existing suites.

## Docs

`WORKBENCH.md`, `DESIGN.md`, `SECURITY.md`, `ARCHITECTURE.md` and the README are updated with the code.
