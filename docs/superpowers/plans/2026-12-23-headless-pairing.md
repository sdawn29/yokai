# Headless Mac and pairing: plan

**Goal:** Pair a phone on the local network by QR code, with the desktop app or a headless Yokai.
**Spec:** `docs/superpowers/specs/2026-12-23-headless-pairing-design.md` (approved). Mock: `docs/mocks/pairing.html`.
**Constraints:** off by default; only private source addresses; codes, tokens and cookies never logged; approval never from the page or the network; `uqr` 0.1.3 is the only new dependency; tests use temporary profiles and loopback.

## Tasks
1. `service/remote/certificate.ts` (`ensureCertificate(folder, name)`), `devices.ts` (`DeviceStore`), `pairing.ts` (`Pairing.start/claim/state/cancel`). Test: `test/remote.test.ts`.
2. `service/remote/server.ts` (HTTPS listener and pair page) and `access.ts` (`RemoteAccess`: saved setting, listener, status). Test: same file.
3. Contract `remote.ts` (`getRemoteAccess`, `setRemoteAccess`, `startPairing`, `cancelPairing`, `removeDevice`), handlers, preload, `DesktopState.remoteAccess`; closing the window keeps Yokai running while it is on.
4. Settings, Devices page from the mock.
5. `service/headless.ts`, `service/remote/control.ts` (owner-only socket), `cli/yokai.ts`, `pnpm yokai`. Test: socket and headless start.
6. ARCHITECTURE, SECURITY, DECISIONS, ROADMAP, README; all checks.
