# Yokai Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run Yokai's backend as its own process, started by the desktop app, with no visible change.

**Architecture:** First replace direct window and dialog use with a `Host` interface while everything still runs in Electron main. Then move the backend to `src/service`, add a validated message channel, and switch main to a forked service. Main keeps the window, dialogs and caller checks.

**Tech Stack:** Electron 45.6.1 in Node mode, `child_process.fork`, `node:sqlite`, Zod, `node:test`, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-yokai-service-design.md`

## Global Constraints

- macOS only. No network listener, new screen or new setting.
- The workbench contract, preload API and renderer do not change.
- Only files in `apps/desktop/src/main` may import `electron`.
- Only main reads the answer to a confirmation. The workbench page cannot answer one.
- `ELECTRON_RUN_AS_NODE` never reaches agents, extensions' programs, Git hooks or shells.
- Shutdown and profile lock waits are at most 10 seconds.
- Tests use mocks and temporary profiles, never the real profile, saved tokens or signed-in agents.
- No ellipses in UI text.
- Work on a branch, not `main`. Every task ends with lint, typecheck and tests passing, then a commit.

## Review Focus

- Quitting from the terminal with Ctrl-C signals both processes: threads are still saved. (Task 5)
- An extension that hangs or ignores a stop signal is still ended. (Task 2)
- The window closes while a confirmation or folder picker is open: the answer is no and nothing runs. (Task 1)
- The service crashes while a confirmation is open: the question goes away and cannot be answered later. (Task 6)
- A message with 12 MB of attachments still sends. (Task 4)

## Files

| File in `apps/desktop/src` | Holds |
|---|---|
| `service/host.ts` | The `Host` interface, the attached host and the one-dialog lock |
| `service/launch.ts` | Profile folder, app folder and versions given at start |
| `service/receive.ts` | Size limits, schema validation and dispatch, from `main/ipc.ts` |
| `service/profile-lock.ts` | The exclusive lock on the profile |
| `service/entry.ts` | Starting, connecting and stopping the service |
| `shared/service-messages.ts` | Message schemas for the channel |
| `main/desktop-host.ts` | `Host` implemented with Electron |
| `main/service-process.ts` | Starting, calling, restarting and stopping the service |

Moved from `main/` to `service/` with their names kept: `runtime`, `agents`, `extensions`, `providers`, `model-catalogs`, `operations`, `workspaces`, `provider-settings`, `credential-prompt`, `editor`, `log`, `handlers`.

Commands, from the repository root:

- Unit: `pnpm build && pnpm --filter @yokai/desktop test`
- Electron: `pnpm test:desktop`
- Static: `pnpm lint && pnpm typecheck`

---

### Task 1: The host interface

**Files:** Create `service/host.ts`, `main/desktop-host.ts`, `test/service.test.ts`. Modify `main/{runtime,agents,extensions,workspaces,provider-settings,handlers,index}.ts`, `apps/desktop/package.json` (add `service.test.js` to `test`).

**Produces:**

```ts
export interface Host {
  confirm(question: Confirmation): Promise<boolean>;
  chooseFolders(options: { title: string; buttonLabel?: string; multiple?: boolean; create?: boolean }): Promise<string[] | undefined>;
  chooseFile(options: { title: string; buttonLabel: string; defaultPath?: string }): Promise<string | undefined>;
  copyText(text: string): Promise<void>;
  openLink(url: string): Promise<void>;
  openFolder(folder: string): Promise<boolean>;
  showInFolder(file: string): Promise<void>;
  trash(file: string): Promise<void>;
  /** False when the system has no notifications. */
  notify(notice: { title: string; body: string; silent: boolean; onlyUnfocused: boolean }): Promise<boolean>;
  appIcon(app: string): Promise<string | undefined>;
}
export interface DesktopState { preferences: Preferences; running: number; needingAnswer: number }
export function attachHost(host: Host): () => void; // the returned function detaches
export function requireHost(): { host: Host; signal: AbortSignal }; // signal aborts on detach
export function withDialog<T>(invoke: (host: Host, signal: AbortSignal) => Promise<T>): Promise<T>;
// main/desktop-host.ts
export function desktopHost(owner: BrowserWindow): Host;
export function applyDesktopState(state: DesktopState): void; // theme, background, badge, keep-awake
```

- [ ] **Step 1: Baseline.** Run the static, unit and Electron commands and record the results. Do not continue past an unexplained failure.
- [ ] **Step 2: Write failing tests** in `test/service.test.ts` with a fake host:
  - `one dialog is open at a time`: a second `withDialog` rejects with code `BUSY`; after the first settles, another succeeds.
  - `no dialog opens without a host`: `withDialog` rejects with `FORBIDDEN`.
  - `closing the window answers no`: detaching while `confirm` is pending makes `withDialog`'s signal aborted and `confirm` resolve `false`, even if the fake later answers `true`. A pending `chooseFolders` or `chooseFile` resolves `undefined`.
- [ ] **Step 3: Run the unit command.** Expected: the new tests fail because `service/host` is missing.
- [ ] **Step 4: Implement both files.** `attachHost` wraps the host so detaching settles pending questions as above. `desktopHost` moves the existing Electron calls without changing their options.
- [ ] **Step 5: Replace direct use.** Every `window`, `dialog`, `clipboard`, `shell`, `Notification` and `nativeImage` use in the modified backend files goes through the host. `owner.isDestroyed()` and `window !== owner` checks become `signal.aborted`. `withDialog`, `asking`, `confirmSetup` and `selectFolders` share the one `withDialog`. `applyPreferences` and `showActivity` publish a `DesktopState`, which main applies and reads for the quit question.
- [ ] **Step 6: Run all commands.** Expected: the new tests pass and the rest match the baseline.
- [ ] **Step 7: Commit** `refactor(desktop): reach the desktop through a host interface`.

### Task 2: Extensions as plain child processes

**Files:** Modify `main/extensions.ts`, `extension/entry.ts`. Create `extension/start-host.ts`. Test `test/service.test.ts`.

**Produces:** `startExtensionHost(root: string, env: Record<string, string>): Transport`, using the existing `Transport` from `extension/supervisor.ts`.

- [ ] **Step 1: Write failing tests** using temporary extension folders:
  - `an extension's environment holds no Electron variable`: a command returning `process.env.ELECTRON_RUN_AS_NODE ?? 'none'` gives `none`.
  - `an extension that ignores a stop signal is ended`: with a `SIGTERM` handler and an endless loop, `onExit` runs within 2 seconds of `kill()`.
  - `a message to an ended extension does not throw`: `send` after exit is ignored.
- [ ] **Step 2: Run the unit command.** Expected: fail, `start-host` is missing.
- [ ] **Step 3: Implement.** Use `fork` with `serialization: 'advanced'`, stdio `['ignore', 'ignore', 'ignore', 'ipc']` and `SIGKILL`. Set `ELECTRON_RUN_AS_NODE` only when `process.versions.electron` is present; `entry.ts` deletes it before loading the extension. Treat a spawn `error` as an exit. Remove the `parentPort` branch from `entry.ts`.
- [ ] **Step 4: Run all commands.** Expected: pass, including `desktop/extensions.test`.
- [ ] **Step 5: Commit** `refactor(extensions): run extensions as plain child processes`.

### Task 3: Move the backend out of main

**Files:** Move the twelve files listed above. Create `service/launch.ts`, `service/receive.ts`. Modify `main/ipc.ts`, `main/index.ts`, `eslint.config.js`, `test/ipc.test.ts`, `test/preferences.test.ts`.

**Produces:**

```ts
export interface Launch {
  profile: string; appFolder: string; version: string;
  electron: string; chrome: string; systemVersion: string;
}
export function setLaunch(value: Launch): void; // before runtime.ts is loaded
export function launch(): Launch;               // throws when not set
// service/receive.ts; IpcHandlers moves here
export function receive<K extends keyof Actions>(handlers: IpcHandlers, action: K, args: unknown): Promise<Result<Actions[K]['result']>>;
// main/ipc.ts
export function fromWorkbench(sender: Sender): boolean;
```

- [ ] **Step 1: Change the tests first.** In `ipc.test.ts`, drop the sender argument from `receive`. Test every rejected sender in the existing window, subframe, origin and URL cases against `fromWorkbench`, plus the valid sender and a valid hash route. Keep every payload assertion.
- [ ] **Step 2: Run the unit command.** Expected: compile errors for the missing exports.
- [ ] **Step 3: Move the files with `git mv`** and implement the interfaces. `service/runtime.ts` takes paths from `launch()`. The single-instance lock, `currentTheme` and window state stay in main. For this task only, main sets `launch` before loading the service modules in process. A rejected sender still gets `FORBIDDEN` with today's message.
- [ ] **Step 4: Add the lint rule:** `no-restricted-imports` for `electron` in `apps/desktop/src/**/*.ts`, ignoring `apps/desktop/src/main/**`. Confirm it by adding an import to `service/log.ts`, seeing lint fail, and removing it.
- [ ] **Step 5: Run all commands.** Expected: pass.
- [ ] **Step 6: Commit** `refactor(desktop): separate the backend from Electron main`.

### Task 4: The message channel

**Files:** Create `shared/service-messages.ts`, `shared/channel.ts`. Test `test/service.test.ts`.

**Produces:**

```ts
export type ToService =
  | { kind: 'call'; id: number; action: keyof Actions; args: unknown }
  | { kind: 'host-result'; id: number; result: Result<unknown> }
  | { kind: 'attach' } | { kind: 'detach' } | { kind: 'cancel-all' } | { kind: 'shutdown' };
export type FromService =
  | { kind: 'ready'; state: DesktopState }
  | { kind: 'failed'; reason: 'locked' | 'start' }
  | { kind: 'result'; id: number; result: Result<unknown> }
  | { kind: 'event'; name: 'workbench' | 'view' | 'agent' | 'terminal'; payload: unknown }
  | { kind: 'host'; id: number; method: keyof Host; args: unknown[] }
  | { kind: 'state'; state: DesktopState };
export const toService: z.ZodType<ToService>;
export const fromService: z.ZodType<FromService>;
/** Matches numbered requests to results. */
export class Pending {
  add(send: (id: number) => void): Promise<Result<unknown>>;
  settle(id: number, result: Result<unknown>): void;
  failAll(error: Problem): void;
}
export function remoteHost(send: (message: FromService) => void, pending: Pending): Host;
export function answerHost(host: Host, request: Extract<FromService, { kind: 'host' }>): Promise<Result<unknown>>;
```

- [ ] **Step 1: Write failing tests:**
  - `unknown and malformed messages are refused`: an unknown kind, unknown action, `host` method `constructor`, non-integer id and an extra field all fail to parse.
  - `results reach their own request` when settled out of order; an unknown id is ignored.
  - `every waiting request fails when the channel ends`: `failAll` resolves each with `ok: false` and the given error.
  - `each host method crosses the channel`: for all ten, `remoteHost` joined to `answerHost` and a fake returns the same value, including `undefined`.
  - `a host result of the wrong type is refused`: `confirm` answered with `'yes'` resolves `false`.
  - `a large message crosses a real process`: a `call` with 12 MB of text returns intact from a forked echo fixture using `serialization: 'advanced'`.
- [ ] **Step 2: Run the unit command.** Expected: fail, modules missing.
- [ ] **Step 3: Implement.** Strict Zod objects. Host arguments and results have a schema per method. Events keep an unknown payload, because the renderer client already validates it.
- [ ] **Step 4: Run the static and unit commands.** Expected: pass.
- [ ] **Step 5: Commit** `feat(desktop): add the service message channel`.

### Task 5: The service process

**Files:** Create `service/profile-lock.ts`, `service/entry.ts`. Test `test/service.test.ts`.

**Consumes:** `setLaunch`, `receive`, `attachHost`, `remoteHost`, `Pending` and the message schemas.

**Produces:** `lockProfile(folder: string, waitMs = 10_000): { release(): void } | undefined`, and `dist/compiled/src/service/entry.js`, started with `Launch` as JSON in its first argument.

- [ ] **Step 1: Write failing tests** that fork `entry.js` with plain Node and a temporary profile:
  - `the service runs with no Electron app`: it sends `ready`, answers `getAppInfo` with the launch version, and exits 0 after `shutdown`.
  - `a second service cannot use the same profile`: with a 200 ms wait, `lockProfile` in a second process returns `undefined`; it succeeds after the first is killed with `SIGKILL`.
  - `losing the desktop saves and exits`: create a mock thread, disconnect, expect exit 0 and the thread present when a new service starts.
  - `Ctrl-C saves and exits`: the same with `SIGINT`, and with `SIGINT` followed at once by `shutdown`.
  - `the service drops Electron's variable`: started with `ELECTRON_RUN_AS_NODE=1` and `SHELL=/bin/sh`, `echo [$ELECTRON_RUN_AS_NODE]` in a thread's terminal prints `[]`.
- [ ] **Step 2: Run the unit command.** Expected: fail, entry missing.
- [ ] **Step 3: Implement `lockProfile`:** open `service.lock` in the profile with `DatabaseSync` and `timeout: waitMs`, then hold `BEGIN EXCLUSIVE`. Only a busy error returns `undefined`; others throw.
- [ ] **Step 4: Implement `entry.ts`** in this order: delete `ELECTRON_RUN_AS_NODE`, parse and set `Launch`, take the lock, and only then load the backend modules. Run the startup now in `main/index.ts` (stores, history, agents), then send `ready`. The first `attach` restores extensions and starts update checks. `detach` clears the project draft. Shutdown is today's `before-quit` cleanup, runs once whatever starts it, releases the lock last and exits. A lock failure sends `failed` with `locked`; any other startup error logs and sends `start`.
- [ ] **Step 5: Run the static and unit commands.** Expected: pass.
- [ ] **Step 6: Commit** `feat(desktop): add the Yokai service process`.

### Task 6: Switch the desktop app to the service

**Files:** Create `main/service-process.ts`, `test/desktop/service.test.ts`. Modify `main/index.ts`, `main/confirmation-view.ts`.

**Produces:**

```ts
export interface ServiceProcess {
  ready: Promise<DesktopState>;
  call(action: keyof Actions, args: unknown): Promise<Result<unknown>>;
  attach(host: Host): void;
  detach(): void;
  cancelAll(): void;
  stop(): Promise<void>; // SIGKILL after 10 seconds
}
export function startService(launch: Launch, on: {
  event(name: string, payload: unknown): void;
  state(state: DesktopState): void;
  restarted(): void;
  failed(reason: 'locked' | 'start' | 'crashed'): void;
}): ServiceProcess;
```

- [ ] **Step 1: Write failing Electron tests.** Find the service with `pgrep -P <application pid> -f service/entry.js`.
  - `the backend runs in its own process`: exactly one service while open, none after closing.
  - `a crash keeps the thread`: start a mock turn, `SIGKILL` the service, expect the workbench to load again with the prompt shown and the turn interrupted, then send another prompt successfully.
  - `a crash withdraws an open question`: with `askTrust`, kill the service while the trust question shows; the question closes, the folder stays untrusted and no agent starts.
  - `quitting ends every process`: with a terminal and an extension running, no descendant remains 12 seconds after quitting.
- [ ] **Step 2: Run `pnpm test:desktop`.** Expected: the new tests fail because there is no service process.
- [ ] **Step 3: Implement `startService`.** Fork `entry.js` with `serialization: 'advanced'`, `ELECTRON_RUN_AS_NODE: '1'` and stdio `['ignore', 'inherit', 'inherit', 'ipc']`. Calls wait for `ready`. An unexpected exit fails waiting calls with `INTERNAL` and `Yokai’s service stopped.`, closes any open question, then restarts once and calls `restarted`. A second exit within 60 seconds calls `failed('crashed')`.
- [ ] **Step 4: Switch `main/index.ts`.** Remove the in-process backend. IPC checks `fromWorkbench`, then calls the service. Events go to the window only while it shows the workbench document. Wait for `ready` before creating the window, attach after it loads, and reload and attach again after a restart. `confirmOver` takes an abort signal that answers no. Failures use `dialog.showErrorBox`, then exit:
  - `locked`: `Yokai is already running` / `Quit the other copy, then open Yokai again.`
  - `start`: `Yokai could not start` / `Open Yokai again. If this keeps happening, check the log.`
  - `crashed`: `Yokai stopped working` / `Your threads are saved. Open Yokai again to continue.`
- [ ] **Step 5: Run all commands.** Expected: pass. Change an existing Electron test only where it reached backend code through main, and list each change in the commit body.
- [ ] **Step 6: Commit** `feat(desktop): run the backend as a service`.

### Task 7: Check the risks and update the docs

**Files:** Modify `docs/{ARCHITECTURE,SECURITY,DECISIONS,ROADMAP,WORKBENCH}.md` where they describe the main process, and `README.md` if commands change.

- [ ] **Step 1: Keychain.** With a throwaway service name and value, save an entry from Electron main and read it from a forked Node-mode process. Record whether macOS asks, then delete the entry. If it asks, add `readSecret`, `saveSecret` and `removeSecret` to `Host`, use them for `CredentialStore`, and extend Task 4's method test.
- [ ] **Step 2: Folder access.** Ask the owner to open a project in Documents and confirm that any macOS prompt names Yokai. Report it as unchecked if they have not.
- [ ] **Step 3: Speed.** On the starting commit and this branch, measure 100 single-key terminal echoes and the time to print `seq 1 200000`. Report both medians. Investigate if echo is more than 10 ms slower or printing more than 20% slower.
- [ ] **Step 4: Look at the app.** Run `pnpm start` and check a mock thread, Files, Changes, a terminal, an extension view, Settings, a theme change and quitting during a turn.
- [ ] **Step 5: Update the docs.** Record the process diagram, file tables, trust boundary, lock, crash behavior and the environment rule. Note that packaging must keep Electron's `runAsNode` fuse on.
- [ ] **Step 6: Run all commands** and report the actual results against the Task 1 baseline.
- [ ] **Step 7: Commit** `docs: describe the Yokai service`.
