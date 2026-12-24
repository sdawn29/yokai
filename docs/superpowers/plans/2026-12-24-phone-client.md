# Phone and web client, part 1: plan

Design: [phone client design](../specs/2026-12-24-phone-client-design.md). Built in this session without subagents.

1. **Host per request.** `service/host.ts`: `runWithHost` (AsyncLocalStorage), `desktopHost()`, one dialog per host, `subscribe()` for events.
2. **App over HTTPS.** `service/remote/app.ts`: served files listed from `apps/web/dist`, `POST /rpc`, `GET /events`, `POST /answer`, `GET /folders`. `server.ts` passes paired requests to it and revokes streams on removal. `backend.ts` supplies the handlers. Test: `test/remote.test.ts`.
3. **Questions.** Each client's host asks over its stream. Confirm, folder and file, copy, link. Trash and notify use the desktop's when there is one.
4. **Web bridge.** `apps/web/src/platform/remote-bridge.ts` implements `DesktopApi`; `features/remote` draws the questions and folder browser.
5. **Phone layout**, below 640 px: sidebar and pane start shut, pane is full screen, header shows the title, no key hints on touch, 44 px hit areas. Controls that act on the Mac's screen are hidden.
6. **Check** with a phone-sized window in Electron, then update the docs.
