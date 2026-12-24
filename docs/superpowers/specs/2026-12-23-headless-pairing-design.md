# Headless Mac and pairing: design

Status: approved by the owner. Built. One change after the first real phone: where the Mac does not resolve its `.local` name, the certificate and the code use its network address. Step 2 of the plan in [the service design](2026-12-23-yokai-service-design.md). Mock: `docs/mocks/pairing.html`.

## Why

The owner wants Yokai on a Mac mini or home server with no screen, and wants a phone or browser to connect to it, or to the desktop app, by scanning a QR code. For now this works on the local network only (the owner's decision). Step 2 builds the connection and the pairing. The full phone and web workbench follows in steps 3 to 5.

## Goals

- Turn on **remote access** in the desktop app and pair a phone by scanning a QR code.
- Install Yokai on a Mac without opening the desktop app: it starts at login, and `yokai pair` prints a QR code in a terminal, also over SSH.
- Each device has its own access, listed and removable.
- Nothing listens on the network until the owner turns it on, and only addresses on the local network are answered.

## Not in step 2

- Threads, prompts, approvals, files, Git or the terminal on a phone. A paired device sees only a page that says it is paired.
- Adding projects, trusting folders or signing in to providers on a headless Mac. Step 3 needs these and designs them.
- Use away from home. Tailscale or a relay can be added later over the same pairing.
- A signed installer, Linux, Windows.

It has failed if anything listens while remote access is off, an unapproved device learns anything, a code or token reaches a log, anything is sent unencrypted, or an address outside the local network is answered.

## Approaches

### Securing the connection

The network is the home network. A phone browser still needs encryption, and no public authority issues certificates for a home Mac.

| Approach | Trade-off |
|---|---|
| **Yokai's own certificate (chosen)** | Encrypted, nothing to install. The phone's browser warns once that the certificate is unknown, and you continue |
| Plain HTTP | No warning, but anyone on the Wi-Fi can read prompts and replies and copy the device's cookie |
| Install Yokai's certificate authority on the phone | No warning and protection from an impostor, but several steps in iPhone settings. Can be added later |
| Tailscale | A trusted certificate and use away from home. Left out by the owner for now |

**What the chosen approach does not cover:** someone already on the network who can intercept traffic while a device pairs could pose as the Mac. Listening alone is not enough.

### The desktop app after you quit it

| Approach | Trade-off |
|---|---|
| **Quit stops remote access (chosen)** | Small. An always-on Mac uses the headless install instead |
| The service stays running after quit | Convenient, but the desktop must learn to join a running service, with version differences to handle. A later step if wanted |

Today closing the window quits Yokai. With remote access on, closing the window leaves it running in the Dock, and Quit stops it. With it off, nothing changes.

### Phone client

A web app, served by the service. The same page serves browsers, and nothing goes through an app store. A native app can come later over the same pairing.

## Shape

```text
Phone browser ── HTTPS on the local network ──────────── port 47821 ───────── Service
Desktop window ── preload ── Electron main ── private process channel ─────────┘
yokai command ─────────────────────────────── owner-only Unix socket ──────────┘
```

The service is the same program in both installs. Only what starts it differs.

## Remote access

Off by default. Turning it on:

1. A [confirmation](../../SECURITY.md#confirmations) says that devices on this network will be able to reach the pairing page.
2. On first use the service makes a key and a self-signed certificate with `/usr/bin/openssl`, kept in the profile and readable by the owner alone. The certificate names `<mac>.local` and is made again only when that name changes, so the phone's exception stays.
3. It listens on port 47821. A connection from an address that is not private (the RFC 1918 and link-local ranges, and their IPv6 counterparts) is closed at once, so a forwarded router port does not work.

The setting is saved, and the listener opens again when the service starts. A busy port or a certificate that cannot be made is shown as the reason. Turning it off closes the listener and keeps the paired devices.

A laptop with remote access on also listens on any other private network it joins, such as a café's. The setting says so.

macOS may ask to allow incoming connections.

## Pairing

1. **Show a code.** **Add device** in Settings → Devices, or `yokai pair`. The QR code holds `https://<mac>.local:47821/pair#<code>`. The code is 128 random bits, works once, lasts 5 minutes, and only one exists at a time. It is kept in memory. A new code replaces it, and closing the desktop window cancels it, since nobody could then approve. It sits after `#`, so it is never sent in a request line or written to a log. The dialog and the terminal say that the phone will warn about the connection the first time.
2. **Claim it.** The phone camera opens the page, and the person continues past the certificate warning. It removes the code from the address bar and sends it with a device name. The service answers with a device token in a cookie (`__Host-` name, `Secure`, `HttpOnly`, `SameSite=Strict`), and the device is **waiting**.
3. **Approve on the Mac.** The desktop asks in a confirmation drawn by main, which the workbench page cannot answer. `yokai pair` asks in the terminal. No is the default. A waiting device that is not approved within 2 minutes is forgotten.

The second step protects against someone else scanning or photographing the code: it is visible on screen, and approval names the device that claimed it.

A device name is 1 to 40 characters from the phone, shown as text only. The command line removes control characters before printing it.

## Network surface

The listener serves only:

| Request | Answer |
|---|---|
| `GET /pair` | One self-contained page with a strict content security policy |
| `POST /pair` | Claims a code |
| `GET /me` | The device's name and state, and the Mac's name |

No workbench operation is reachable over the network in step 2. Step 3 adds them one by one from an allowlist.

- `Host` must be `<mac>.local` or the loopback address, with the port, which stops DNS rebinding. `POST` also needs a matching `Origin` and a JSON body of at most 4 KB.
- Nothing a request says about who sent it is trusted, only the token.
- Failed claims are rate limited.
- Tokens are 256 random bits. The service stores only their SHA-256 in `devices.json`, readable by the owner alone, with name, approval date and last use. A removed device is refused at its next request.
- Codes, tokens and cookies are never logged.

## Settings → Devices

Under **System**. A **Remote access** switch, then what is missing and how to fix it, or the address and **Add device**. The device list, with **Remove** on each row, shows whenever a device exists, also while remote access is off, so a lost phone can be removed at any time. **Add device** opens a dialog with the QR code, **Copy link** and the time left. The QR code is always dark on light, so cameras read it in every theme. Scenes are in the mock.

## Headless Mac

Install from a clone, on a Mac where someone is logged in:

```bash
pnpm install && pnpm build
pnpm yokai install    # starts at login, and now
pnpm yokai pair       # asks to turn remote access on if it is off,
                      # then prints the code and asks to approve the device
```

| Command | Does |
|---|---|
| `yokai install`, `uninstall` | Adds or removes the LaunchAgent. Uninstall keeps the data |
| `yokai status` | Running, remote access on or off, address |
| `yokai pair` | As above |
| `yokai devices`, `devices remove <id>` | Lists and removes |
| `yokai remote off` | Turns remote access off |

- **LaunchAgent, not a system daemon.** It runs as the person in their login session, which agents and the Keychain need. After a restart someone must be logged in. Automatic login does this, but macOS does not offer it with FileVault on.
- **Sleep.** It runs under `caffeinate -is`. `-s` holds only on mains power.
- **Control socket.** The command talks to the running service over a Unix socket in a folder of the profile that only the owner can open. It never opens the data itself. Being able to open the socket is the permission.
- **One Mac, one Yokai.** The headless service and the desktop app share a profile, so they do not run together. The desktop's "already running" message says how to stop the service.

A signed installer needs an Apple Developer ID and is its own later step.

## Files

- `apps/desktop/src/service/remote/`: the listener, certificate, pairing, device store and control socket.
- A headless entry beside `entry.ts`, with no parent process and no host.
- `apps/desktop/src/cli/`: the `yokai` command.
- New operations in the workbench contract: read and set remote access, start and cancel pairing, remove a device. Approval is a confirmation, not an operation.
- QR codes come from [`uqr`](https://github.com/unjs/uqr) 0.1.3 (MIT, no dependencies), for both the dialog and the terminal.

## Checks

Automated, with a temporary profile and no network beyond loopback:

- Nothing listens while off. A public source address is refused.
- The certificate and key are made once, and only the owner can read them.
- A code works once, expires, and cannot be claimed twice at the same time.
- A waiting, removed or unknown device gets nothing. A wrong `Host` or `Origin` is refused.
- Approval cannot be given by the workbench page or over the network.
- Devices survive a restart. No code or token appears in logs.
- The headless service starts and answers the command line with no Electron app. The desktop then reports it is already running.

By hand, on a home network with a real phone: install, pair, remove, restart, turn off.

## Risks and open checks

- **Not yet tried on a phone.** To confirm while building: that iPhone and Android browsers open `.local` names (older Android may not), and that the certificate warning can be passed from a camera scan.
- **Live updates in step 3.** iPhone Safari is reported to refuse WebSockets to a self-signed certificate even after the warning is passed. Not verified. Test it first in step 3, and use streamed HTTP if so.
- **Keychain and folder prompts** with nobody at the screen. The pending Documents check informs this. Provider sign-in over SSH may fail for the same reason, which step 3 must settle.
- **A lost phone** keeps access on the home network until removed. Device expiry is not in this step.

## Left to the builder

Module boundaries within the new folders, message shapes on the control socket, page styling within DESIGN.md, and how the headless entry finds the version and extension runner. Update ARCHITECTURE.md, SECURITY.md, DECISIONS.md and ROADMAP.md with the change.
