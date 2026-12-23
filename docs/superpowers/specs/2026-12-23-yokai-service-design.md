# Yokai service: design

Status: approved December 23, 2026. Step 1 is built, with [these differences](#built-differently). Covers step 1 in full. Later steps are recorded only as far as they shape step 1.

## Why

The owner wants the full desktop workbench on a phone and in a browser, and a headless Yokai on a Mac mini or home server. Today the backend lives in Electron's main process and answers one window, so nothing else can reach it and it cannot run without a screen.

## Goals

- Run the backend as its own process, the **service**, that never imports Electron.
- The desktop app starts the service automatically. There is nothing for the person to install or start.
- The desktop app looks and behaves as it does today.

## Not in step 1

- Network access, pairing, QR codes, web or phone clients, headless install. No listener is opened.
- Linux and Windows. macOS only for now.
- New screens or settings.

It has failed if saved threads, projects, trust or tokens are lost, if a confirmation can be answered by the workbench page, or if a second process can write the same data.

## Decided by the owner

- A separate service, not a hidden desktop app.
- macOS first; Linux later.
- The service starts with the desktop app.
- A phone connects by scanning a QR code.
- The full workbench is the target for remote clients, not a cut-down companion.

## Approaches

| Approach | Trade-off |
|---|---|
| Serve remote clients from Electron main | Least work, but a headless Mac still needs the desktop app |
| **Separate service (chosen)** | A refactor first; then every client and the headless install share one backend |
| Desktop app with a hidden window | Quick on a Mac mini, but keeps Electron on the server and blocks Linux later |

## Shape after step 1

```text
Workbench page ─ preload ─ Electron main ─ private process channel ─ Service
                           window, dialogs                           agents, projects, git,
                           clipboard, notices                        terminals, extensions, storage
```

### Starting and stopping

- Main starts the service with `child_process.fork`, using Electron's own runtime in Node mode (`ELECTRON_RUN_AS_NODE`). No second Node is shipped. The service removes that variable from its environment at once, so agents, Git hooks and shells do not inherit it.
- Main passes the profile folder, app folder and version. The service sends `ready` with the preferences main needs to colour the window.
- The service holds an exclusive lock on the profile for its whole life. A new service waits up to 10 seconds for an old one to finish, then reports that Yokai is already running. The lock is an open transaction on a small SQLite file, so the system releases it after a crash.
- On quit, main asks the service to shut down and waits for the same cleanup as today, for at most 10 seconds.
- If main disappears, the service sees the channel close, saves and exits.
- If the service crashes, waiting calls fail with a structured error. Main starts it again once and reloads the window; existing recovery marks running turns interrupted. A second crash within a minute shows an error and quits.

### Messages

One private channel carries four kinds of message, each validated on arrival:

1. **Call and result:** the existing workbench operations and schemas, unchanged.
2. **Event:** the existing workbench, view, agent and terminal updates.
3. **Host request and result:** the service asking the desktop to do something only it can.
4. **Lifecycle:** ready, desktop state, cancel all, shut down.

Main keeps the checks on the calling window, frame and origin. The service keeps the size limits and schema validation. The workbench contract, preload API and renderer do not change.

### Host

The service reaches the desktop through one small interface:

- confirm a question, choose folders, choose a file
- copy text, open a link, open a folder, show a file in Finder, move a file to the Trash
- show a notification, read an app's icon
- report running turns and waiting answers, for the badge, keep-awake and quit question

Every operation stays in the service, including ones that end in a desktop action. Main has no business logic. Host requests end when the window closes or the app quits, in place of today's checks on the window object. Confirmations are still drawn by main in their own view, and only main reads the answer.

In later steps each connected client provides its own host, or says which parts it cannot do.

### Files

- `apps/desktop/src/service/`: the shared state, agents, extensions, providers, operations, workspaces, provider settings, model catalogs, editor, log, credential prompt and handlers now in `src/main`, plus the service entry point.
- `apps/desktop/src/main/`: window, preload, assets, confirmation view, caller checks, the host and starting the service.
- Existing `agents`, `projects`, `storage`, `terminal`, `setup` and `extension` folders stay where they are.
- A lint rule forbids importing `electron` outside `src/main`.
- Extension processes start with `child_process.fork` in place of `utilityProcess`. The extension entry point already supports it. Environment limits stay the same.

There is no new package until the headless install needs one.

## Checks

Checked on macOS 26.7.1 with Electron 45.6.1: a forked process in Node mode (Node 24.23.0) opened SQLite with full-text search, ran a terminal through `node-pty`, loaded the Keychain library, started a nested process and exited when its parent disconnected.

Tests for step 1:

- All existing unit and Electron tests pass. A test changes only where it relied on backend code being in main.
- The service starts, answers a call and shuts down with no Electron app present.
- A second service cannot open the same profile.
- Killing the service mid-turn restarts it, keeps the thread and marks the turn interrupted.
- Closing the channel makes the service save and exit.
- A pending confirmation counts as no when the window closes.
- Agents, shells and Git do not receive `ELECTRON_RUN_AS_NODE`.

## Risks

- **Saved tokens:** the service runs as Electron Helper, so macOS may ask again before it reads a token saved by the main app. Test with a throwaway entry. If it asks, Keychain access moves behind the host.
- **Folder privacy prompts:** macOS should still attribute file access to Yokai. Not yet tested.
- **Speed:** updates and terminal output cross one more process. Compare typing and streaming before and after.

## Later steps

Each gets its own design.

2. **Headless Mac and pairing.** An installable service that starts by itself, a secure connection and device pairing.
   - The desktop shows a QR code. A headless Mac prints one in the terminal over SSH.
   - The code holds the service's address and a one-time pairing code that expires. It never holds a lasting credential.
   - Each device gets its own access, which can be revoked. Only owner devices can trust folders and extensions or enter tokens.
   - Open: how a phone reaches the Mac away from home, and whether the service keeps running after the desktop app quits. Proposed: it does only while remote access is on.
3. **Phone and web client.** Threads, prompts and approvals. Open: an installed web app or a native app.
4. **Files, Git and terminal.**
5. **Extensions and settings**, then Linux.

## Left to the builder

Message field names, internal module boundaries within `src/service`, and the order of the moves, provided each commit keeps the app working. Update ARCHITECTURE.md, SECURITY.md, DECISIONS.md and ROADMAP.md with the change.

## Built differently

- **Binaries.** The service runs from Yokai's own binary (`execPath: process.execPath`), not Electron Helper: from the helper, macOS asked before it could read a saved token. Keychain access therefore stays in the service and not behind the host. Extensions run from the helper, whose path main passes with the versions.
- **Events.** Main validates an event's name and shape. The page validates its payload, as before.
- **Start limit.** A service that is not ready within 30 seconds is ended and counts as crashed.
- **Exit code 0.** A service that exits cleanly without being asked was told to stop, for example by Ctrl-C, so Yokai quits and does not restart it.
- **Host requests.** Only questions end when the window closes. After a crash, Electron cannot close a native folder or file sheet, so it stays until the person closes it and its answer is ignored.
- **Extensions.** Each extension process also watches for the death of the service, since one stuck in a loop would not see the channel close.
- **Discard.** A file now goes to the Trash before Git forgets it, so quitting in between cannot lose it.
