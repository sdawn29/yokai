# Phone and web client: design

Status: approved by the owner. All three parts are built. Takes in steps 3 to 5 of [the service design](2026-12-23-yokai-service-design.md), except Linux. Mock: `docs/mocks/phone.html`.

## Why

The owner wants to do from a phone or another computer's browser everything they can do in the desktop app, on the home network.

## Goals

- The same app, with the same look, in a phone or browser that is paired.
- Every desktop feature: threads, projects, files, Git, terminal, extensions, settings.
- It works with the desktop window closed and on a headless Mac.

## Exceptions

| Desktop feature | On a paired device | Why |
|---|---|---|
| Allow a new device, turn remote access on | Only at the Mac | A network request must never approve a device |
| Enter an extension's token | Only at the Mac (a `yokai` command when headless) | The page must not handle secrets |
| Sign in to an agent | Only at the Mac (its command in the terminal tab when headless) | The sign-in opens the Mac's browser |
| Open in editor, Show in Finder, Open folder | Hidden | They act on the Mac's screen |
| Notifications while the page is closed | None | Needs a trusted certificate and an installed web app |

Use away from the home network is still out.

It has failed if an unpaired device can read or do anything, if a paired device can approve another, or if a request from a phone opens a dialog on the Mac.

## Approaches

| Approach | Trade-off |
|---|---|
| **Serve the desktop app (chosen)** | Same look and every feature; the work is phone layout and the few things that need the Mac's screen |
| Separate phone UI (chosen first, then dropped) | Designed for touch, but every feature is built twice and drifts from the desktop |
| Native app | Best phone feel, a second project |

## How it works

```text
desktop window ── preload bridge ──▶ service
phone browser ─── web bridge: POST /rpc, GET /events ──▶ service
```

The renderer already reaches the service through one bridge. A second bridge over HTTPS implements the same interface, so features need no code of their own.

- **Serving.** A paired device gets the app at `/`; an unpaired one only the pairing page. Served files are exactly those the build lists.
- **Requests.** `POST /rpc` takes any operation in the contract except those in Exceptions, with the existing schemas and size limits. It needs the device cookie, the page's `Origin` and a JSON content type.
- **Events.** `GET /events` is a server-sent event stream carrying what the window gets. A new connection starts from whole snapshots. Removing a device closes its stream. Tested on the owner's phone before anything else; if it fails, the page polls.
- **Questions.** Each request has its own host. A confirmation is drawn on the device that asked and answered there. Choosing a folder or file opens a browser of the Mac's folders on the device. Copy and open-link happen on the device. Trash works on a headless Mac too.
- **Signing in to providers** on a headless Mac is done in the terminal tab. Whether the background service can read the saved sign-in is not yet tested.

## Phone layout

Below 640 px the app changes only this. Wider browsers and tablets look like the desktop.

- The sidebar, page and right pane are three screens, swiped between. This replaced a drawer and a full-screen pane; see [DESIGN.md](../../DESIGN.md#on-a-phone).
- Menus, pickers and dialogs are sheets, and one box holds the message, progress and questions.
- Files shows the tree or the file, not both.
- The terminal gets a row of keys: Esc, Tab, Ctrl and arrows.
- Key hints are hidden on touch, hover-only actions are always shown, and hit areas are at least 44 px.

## Security

A paired device is now the same as sitting at the Mac: a terminal, files, Git, settings and trust.

- A lost or borrowed phone can do all of that on the home network until removed.
- The certificate is self-signed. Someone on the network who intercepts traffic, and whom the person clicks past a new warning for, gets the same.
- **Allow this device?**, **Turn on remote access?** and SECURITY.md say this. Devices already paired get it without pairing again.
- Requests, terminal input and message text are never logged.

## Order of building

Each part ends working and tested on the owner's phone.

1. Bridge, serving and phone layout: threads, projects, prompts, approvals, trust, folder browser.
2. Files, Changes, Git and terminal.
3. Settings, extensions and headless sign-in.

## Checks

- Unit: unpaired and removed devices are refused on every route; excepted operations are refused; a confirmation goes only to the device that asked and counts as no when it disconnects; a path outside the served list is not found.
- Electron: a phone-sized window pairs and works through each part with the mock agent and a temporary profile.
- By hand: the same on the owner's phone.

## Risks

- **Size.** The app's assets are 21 MB in all; how much loads first is not yet measured.
- **Long histories** are sent whole on each connect.
- **Two places at once.** A phone and the desktop can answer one approval; the first wins.

## Left to the builder

Message details and module layout. Update ARCHITECTURE.md, SECURITY.md, DECISIONS.md, ROADMAP.md, DESIGN.md, README.md and AGENTS.md's rule that `apps/web` is only the desktop renderer.
