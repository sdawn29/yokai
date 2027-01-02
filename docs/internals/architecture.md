# System architecture

## Milestone 1

```mermaid
flowchart LR
    Components["packages/ui · UI SDK and Tailwind"] --> Web["apps/web · React and Vite"]
    Components --> Storybook["Storybook"]
    Web -->|Static build| Main["apps/desktop · Electron main"]
    Web -->|Typed client and sandboxed preload| Main
    Contract["packages/workbench-contract"] --> Web
    Contract --> Main
    Contract --> Service
    Main <-->|Validated messages over a private process channel| Service["apps/desktop · Yokai service"]
    Service --> Git["Git providers"]
    Git --> Tools["gh and glab"]
    Service --> Registry[Session tool registry]
    Registry --> Client[MCP clients]
    Client --> Upstream[Local or remote servers]
    Service --> Backend["Agents, projects, Git, terminals, storage"]
```

The web workbench builds independently. Electron serves its built assets through the allowlisted `yokai://workbench` protocol. The desktop build uses a sandboxed preload with named operations. Main checks the owning window, top-level frame, origin and document path before it forwards a request to the service. Hash routing uses fragments on the same document. Electron's protocol serves the known app assets and has no HTTP listener.

The internal workbench contract owns the operation names and Zod schemas for requests, results, errors, the agent snapshot and its updates. The service validates requests and their size. The web client validates incoming responses and relays cancellation through the operation's request ID.

## Web workbench

TanStack Router owns navigation and typed route parameters. Each section supplies its contextual left sidebar and the central page. Home supplies its own Files pane. A future page can supply an optional utility pane through the same layout interface.

TanStack Query owns async data and mutation state. Feature key factories define cache identity. Agent sessions have a snapshot key, and pull requests one for each project or thread. Snapshot revisions prevent stale fetches from overwriting newer pushed state. Zustand holds sidebar visibility, selected utility content, sample messages and composer drafts. The router identifies the active mock or sample session.

`packages/ui` wraps UI SDK controls with the Tailwind color tokens and supplies Storybook examples. `packages/workbench-contract` generates the color theme that fills those tokens. Features depend on the component library and a typed platform client. The renderer draws the [Pull requests tab](git-providers.md) from blocks the service sends.

## Main process

`apps/desktop/src/main` holds the Electron part: the window and what only a desktop app can do. It has no business logic. A lint rule keeps `electron` imports inside it.

| File | Holds |
|---|---|
| `preload.ts` | The typed bridge of the workbench page |
| `assets.ts` | The `yokai://` protocol, the content security policy of each page and `startup.css`, the loading screen's colors |
| `app-updates.ts`, `update-installer.ts` | [Updating Yokai](#updating-yokai): finding and downloading a release, and handing it to macOS's updater |
| `ipc.ts` | The check on who calls, before a call is forwarded |
| `confirmation-view.ts` | The question over the window, and reading its answer |
| `desktop-host.ts` | Dialogs, clipboard, links, Trash, notifications, theme, badge and keep-awake |
| `service-process.ts` | Starting, restarting and stopping the service |
| `index.ts` | The window, startup and quitting |

## Updating Yokai

Main does all of it, over its own channels (`appUpdateChannels`), so neither the service nor a paired device has any part in it. `AppUpdates` holds one state, sent to the page as `AppUpdate` on each change:

`idle` → `checking` → `idle`, with a `release` when one is newer → `downloading` → `preparing` → `ready`

1. **Check.** It reads GitHub's latest published release, which leaves out drafts and prereleases, and looks for `Yokai-<version>-<arch>.zip`. When there is none, or the app cannot be replaced where it is, the release is marked `manual` and only its page is offered.
2. **Download.** It writes the ZIP to `updates` in the profile, and compares its size and SHA-256 with what GitHub published.
3. **Prepare.** Electron's `autoUpdater` (Squirrel.Mac) gets a feed file that points to the ZIP on disk. It unpacks the app and checks that it is signed as the running one is. The download is then deleted.
4. **Restart.** Main stops the service as for quitting, then calls `quitAndInstall`. If the person quits instead, Squirrel installs the update then.

`YOKAI_UPDATE_CHECKS=off` stops the automatic checks. A copy whose version is `0.0.0` never asks.

## Service

The backend is a Node process of its own that never imports Electron. Main starts it from Yokai's own binary with `ELECTRON_RUN_AS_NODE`, so no second Node ships. `apps/desktop/src/service` wires it together from the `agents`, `projects`, `storage`, `terminal`, `setup` and `git-providers` folders beside it.

| File | Holds |
|---|---|
| `launch.ts` | What main passes: profile and app folders, and versions |
| `profile-lock.ts` | The lock that keeps a profile to one service |
| `log.ts` | The short event log, which main writes to as well |
| `host.ts` | What the service may ask of the desktop, and the one-dialog-at-a-time lock |
| `runtime.ts` | The stores, and whether Yokai is closing |
| `git-providers.ts` | The [Pull requests tab](git-providers.md) and agent reviews |
| `providers.ts`, `model-catalogs.ts` | Available agents and local models, and the models they offer |
| `agents.ts` | The session controller, history and notifications, and the turn counts sent to main |
| `operations.ts` | Cancellable requests from the window |
| `workspaces.ts` | Choosing, trusting and reading thread folders, and terminals |
| `provider-settings.ts` | Provider settings, installs and updates |
| `editor.ts` | Opening a file in an editor |
| `handlers.ts` | One handler for each operation in the workbench contract |
| `receive.ts` | The size and schema check on each call |
| `backend.ts` | Starting and stopping all of the above |
| `entry.ts` | The process: startup order, messages, signals and exit |

**Messages.** `shared/service-messages.ts` defines what crosses the channel: calls and results, events, host requests and results, and lifecycle messages. Each side validates the shape of every message with a strict schema. A malformed one that names its request fails that request, and any other is ignored. The page validates the content of events and results. The service asks the desktop through the eleven methods of `Host`, whose arguments and results are validated too. Only main reads the answer to a confirmation, and one that is missing or malformed fails the question: nothing is agreed to, and it is not taken for a no. Closing the window answers no.

**Starting.** The service locks the profile, waiting up to 10 seconds for an earlier one to finish, and only then opens its stores, restores threads and sends `ready` with the preferences and what is running. The window does not wait for this: main reads the theme from `workbench/preferences.json`, which only the service writes, and opens the window with the [loading screen](design.md#loading). Calls that arrive before `ready` wait. The lock is an open transaction on `service.lock`, a small SQLite file in the profile, so the system releases it after a crash.

**Stopping.** On quit, main asks the service to stop and ends it after 10 seconds. The service stops its work, saves and exits, and after 9 seconds saves and exits regardless. It does the same when the channel to main closes and on `SIGINT`, `SIGTERM` and `SIGHUP`.

**Crashes.** Waiting calls fail with a structured error. Main starts the service again and reloads the window, and the new service marks running turns interrupted. A second crash within 60 seconds of the last shows an error and quits, as does a failure before the first `ready`. A service that is not ready after 30 seconds is ended and counts as crashed. An unasked exit with code 0 means something told the service to stop, so Yokai quits. Electron cannot close a native folder or file sheet: after a crash it stays until the person closes it, and its answer is ignored.

**Environment.** `ELECTRON_RUN_AS_NODE` is set only on the service, which removes it as it starts, so agents, Git hooks, shells and programs never get it. Packaging must keep Electron's [`runAsNode` fuse](https://www.electronjs.org/docs/latest/tutorial/fuses) on, or the service does not start.

This was built and checked on macOS only.

## Threads on a paired Mac

The service keeps one connection to each paired Mac (`service/remote/link.ts`), as a paired device does: its events stream, checked against the pinned certificate, and `POST /rpc`. `relay.ts` adds that Mac's threads to this one's view, each tagged with `machine`, and sends operations on them there. Only the operations listed in `relay.ts` are sent; others answer that they are not available yet. Files and Changes, Git actions included, are read and run on the other Mac in its copy of the thread's folder, and cancelling such a request is sent there too. **Open pull request** is refused, since it would open a browser there. A fork is made on that Mac. A terminal is a shell there: its output comes over the events stream and goes to this window only, and since each request opens its own connection, typing and resizing for one terminal are sent one at a time, keys pressed meanwhile going together. A paired device's browser does the same (`apps/web/src/platform/terminal-order.ts`). The terminal is read again when the connection's state changes, so output missed while away is shown, as far as the other Mac keeps it. The thread's side pane (open tabs, expanded folders, viewed marks) is kept by this Mac's service in memory, so it starts empty after Yokai quits. Projects are matched by their first folder's `origin` address, never by path. A lost connection reads as reconnecting for 30 seconds, then offline; the last view is kept in memory, and `machine-threads.json` in the profile keeps each thread's title, agent, project, pinned, archived, unread and moved state (`saved-threads.ts`), so after a restart an unreachable Mac's threads are still listed. Their conversations are not kept: an offline thread opened then says it is on the other Mac.

A thread moves in either direction with `moveThread`, which the desktop arranges: `exportThread` on the source, `importThread` on the destination, then `settleMovedThread` on the source. Only a project thread of an external agent that is at rest moves. The export holds the conversation (without attachment pictures, and in a long thread without tool input, output and diffs; at most 3 MB) and a Git bundle of at most 6 MB (of its first folder's repository only): a commit of every file that is not ignored, on top of HEAD, with what `origin` lacks. It is made with a temporary index, so the source's files, index and branches are untouched. The destination matches the project by `origin`, unpacks into a new worktree on a new branch and leaves the work uncommitted there, so staged changes arrive unstaged. The source thread is then read-only (`movedTo`), and the new one starts a fresh agent session from the transcript. If the source cannot be settled, the new copy is deleted. Submodule contents and Git LFS objects are not carried.

`service/remote/ssh-setup.ts` sets a Mac up over SSH in five steps: check macOS, Node.js and pnpm through the login shell, copy the checkout as a tar stream, install and build, `pnpm yokai install`, then `yokai.js pair --json`, which speaks one line of JSON at each turn. It needs Yokai to run from its Git checkout, since there is no packaged build.

## Worktrees

A new project thread of an external agent may ask for its own checkouts (`createAgentSession` with `worktree`). The service runs `git worktree add` from the current commit of every repository with a commit that holds one of the project's folders, under `~/.yokai/worktrees/<repository>/<id>`. All of them are on one branch, `yokai/<name>`, named from a few words of the first message, with a number when any of the repositories has that branch already (`projects/worktree.ts`). Other folders are worked in where they are. If one checkout fails, those already made are removed. The thread keeps its project; wherever its folders are read, those in a copied repository are swapped for the same folders in its checkout, so the agent, Files, Changes, Git and Terminal all work there. Uncommitted and ignored files stay in the original. A fork shares its source's checkouts. The window is told only the branch, and `readRepositories` marks the copied ones. A new thread's **Run in** button offers **Local** or **New worktree** for a project with a committed repository. If making them fails or is cancelled, the checkouts and branches already made are removed.

A project's `environment` (`projectEnvironment` in the contract) readies its checkouts before the agent starts (`projects/worktree-environment.ts`). Listed files are copied from each project folder to the same place in its checkout, then `setup` runs once with `/bin/sh -ec` in the first project folder that has a checkout, never in an original. It has the login shell's PATH, no input, a process group of its own and 15 minutes. `createWorktrees` and `restoreWorktrees` take this as `prepare`, so a failure removes the checkouts like any other. The window cancels with the `requestId` it sent. Work moved from another Mac arrives without it. Actions are only text here: the window writes one to a new terminal, as it does for a code block.

Each worktree records the branch and commit it was made from. `readRepositories` adds how far a copied repository is ahead of and behind that branch, `readWorkspaceChanges` with `base` compares with the commit where they parted, and the `merge` action (`projects/worktree-merge.ts`) brings the work back: the base is merged into the checkout, then the base is fast-forwarded. `readThreadWorktree` reports what removing would delete or keep, `removeWorktree` removes the checkouts and records their commits, and `restoreWorktree` makes them again at the same path. All three name only the session. Removal is checked again in the service, whatever the window showed, and closes the thread's terminals first. A thread whose worktree is removed cannot take a turn, and one shared with a fork is removed for both. See [git.md](git.md#finishing-a-worktree).

## A thread's folders

A project thread records the project's folders when it starts, and keeps them. `updateProject` replaces the project's list, so it changes new threads only; before the first change, threads saved without a list take the project's. Resuming, switching agents, Files, Changes, Git and Terminal all read the thread's list, and a folder in it that has moved stops the thread rather than being replaced.

## Remote access

Off by default. When on, the service holds an HTTPS listener on port 47821 (`service/remote/`), with a key and self-signed certificate made by `/usr/bin/openssl`. It names `<name>.local`, or the network card's IPv4 address when the Mac does not resolve its own name, as some managed Macs do not. A new code checks which again. An unpaired device gets the pairing page and three requests, `GET /pair`, `POST /pair` and `GET /me`. A paired one also gets the built workbench and `service/remote/app.ts`, which adds the tags that let a phone install it. The web manifest and its icons are served to anyone on the network, since a phone reads them without its cookie. The touch icon is also inlined in a paired device's page, because iOS fetches a linked one apart from Safari and its certificate exception.

The page has no preload, so `apps/web/src/platform/remote-bridge.ts` implements the same `DesktopApi`: each operation is a `POST /rpc`, and events arrive on `GET /events` as a server-sent stream. Each stream has a host of its own, carried through its requests by `AsyncLocalStorage`: confirmations, folder and file choices, copy and open-link are sent to that device and drawn by `features/remote`, so they work with the desktop window closed or with no desktop at all. On a device below 640 px the sidebar, page and right pane are three screens in a scroll-snap strip (`app/rooms.ts`). The setting, certificate and paired devices are in `remote/` in the profile. The window manages it through named operations like any other, and Electron main draws the approval question. While it listens, closing the window leaves Yokai running.

`service/headless.ts` runs the same backend with no desktop app and no host, started by a login item that `yokai install` writes. The `yokai` command talks to it over a Unix socket in the profile's `control/` folder and never opens the data itself; `yokai token` sends a typed token this way, after the service has named where it goes. Both use one profile, so the lock lets only one run.

## Agent sessions

The service owns the bounded live session controller. The mock adapter streams deterministic text chunks and can pause for a simulated approval. The selected folder is the working directory for Codex App Server and the Grok Build ACP v1 adapter. Claude Code runs through the Claude Agent SDK, which drives the installed `claude`. Codex and Grok Build use bounded newline-delimited JSON-RPC over stdio. Yokai reuses the provider session ID until the connection ends. Stop sends Codex `turn/interrupt`, the ACP cancel notification or the SDK's `interrupt()`. If the agent fails to settle within two seconds, Yokai closes the connection and terminates the adapter process. App shutdown also closes agent processes.

The controller assigns turn and approval IDs, cancels active work with an abort signal, and publishes revisioned updates through the validated Electron bridge. Each update holds only the threads that changed or were removed since the one sent before it, and a changed thread the window already holds carries only its changed turns. The service sends at most one update every 50 ms, and sends any waiting one before answering a request for the whole snapshot. A window holding any other revision, or missing a turn an update relies on, reads the whole snapshot again. Neither carries tool input, output or diff text: a tool call lists its files with their line counts, and a turn diff lists its files. The window reads the bodies with `readTurnDetails` when a row or the Changes view is open, and reads them again when they change. Past eight connected external sessions, the controller closes the least recently used one that can resume and has nothing under way. Navigation leaves the run active, and a renderer reload fetches the latest snapshot. Drafts live in the renderer until their first prompt is submitted. The service loads Grok Build's account catalog from the `modelState` of its ACP `initialize` response, Codex with `model/list` and Claude Code from the Agent SDK's `initializationResult()`. Yokai saves Grok Build and Claude Code catalogs in the local workbench database and shows them while discovery refreshes in the background. Entries are scoped to the provider executable and, for Claude Code, the project or standalone draft. Codex model lists stay in memory because the signed-in account can change independently of the executable. The service checks explicit choices against the available catalog, then confirms them with the live session. A running thread advertises its own models through the adapter. The controller serializes those model changes with turns.

The typed `switchAgent` operation swaps an idle thread's adapter while preserving the Yokai thread ID, title and recorded turns. It locks the thread while resolving project folders or a standalone workspace and rejects a concurrent prompt or model change. The service revalidates project roots and reuses a standalone thread's folder, or makes one for a thread that has none (`projects/thread-folders.ts`). A switch closes the old adapter. The next prompt opens a fresh provider session and carries the user's prompt alone, unless `sendAgentPrompt` has `includeConversation`. An external agent new to a thread with turns has a `handoff` on its session: how many messages it would get as written, how many summarized, and whether a summary is running or failed. It is derived and never saved. `sendWithConversation` builds the context before it starts a turn, so a failed or cancelled summary leaves no turn, keeps the live thread and keeps the draft. `requestId` lets the window cancel it, also for a thread on another Mac. The turn is stored as typed with `conversationIncluded`. An agent that fails before answering is offered the conversation again. New turn records include their provider. The history reader accepts earlier records and a switch records the prior provider on those turns before changing the thread's active agent.

The service stores projects, threads, and turns in `workbench/workbench.sqlite` under the Electron profile. On first launch it validates and imports the previous versioned project and thread JSON files in a single transaction and leaves the originals intact. Provider settings remain in `workbench/settings.json`. Thread changes are batched on a 250 ms timer. Each checkpoint serializes only the threads that changed since the last successful save, then updates changed rows and the SQLite FTS5 index used by Search. Removing a project detaches its stored threads and clears their reconnect bindings in the same transaction. Deleting a thread removes its rows and search entry before it leaves the in-memory list, so a failed write keeps the thread. A running turn blocks deletion. A graceful quit marks live turns interrupted, expires pending approvals and flushes history before exit. After an abrupt exit, startup applies the same status recovery to the most recent checkpoint. Loading history restores project associations, prompts, responses, the last known model, and bounded Activity edit diffs with their expanded sections and the open state of Activity panels and saved edits, and each diff’s selected change and viewport offsets. Files pane state is stored with each thread. Standalone external-agent threads retain their selected workspace for transcript continuation. Standalone threads with saved diffs or Files pane state also retain their selected workspace for file previews. Yokai stores the external provider session ID and original canonical workspace roots after a successful turn when the provider advertises reconnection. Imported version 1 history contains only the transcript. Live adapter state and approval grants stay out of saved thread metadata. The renderer receives the transcript and a resumption flag through the preload bridge. The renderer requests reconnection when an eligible saved thread opens and shares any in-flight request for that thread. The composer accepts drafts during reconnect and enables Send after the service revalidates the original roots and reconnects using the advertised ACP method. Provider replay stays out of the local transcript. Restored mock threads create a fresh mock adapter on the next prompt.

The send action also accepts an explicit transcript continuation flag for restored external-agent threads. The service resolves the current workspace and sends the new message with a bounded JSON excerpt of the most recent saved prompts and replies through the existing prompt adapter. Yokai stores the new message as entered and keeps the existing thread ID, title, and turns. A completed turn can establish a new reconnect binding. After a cancelled or failed first turn, the thread can start a fresh session again.

Native threads build a rolling model-generated summary when earlier completed turns leave the recent-message budget. The bounded summary is stored in thread metadata with the last summarized turn ID. Requests include the summary, recent turns, and the current prompt. Summarization runs without tools. On an explicit input-context rejection before the first reply, the native adapter can compact further and retry once.

When an external bridge reports an identifiable context-window error, Yokai records the interrupted turn and retires the provider session. On the next user message, Yokai asks the same provider to summarize older turns in bounded batches. It saves summary checkpoints separately and starts a fresh session with the summary and recent turns. The workspace is revalidated before sending the user message. Pending recovery and summary checkpoints survive restart. Transcript storage and rendering keep the original prompts and replies for both paths.

## Undoing a turn

`FileSnapshots` (`projects/file-snapshots.ts`) copies a thread's folders before and after each turn of an external agent. Each folder has a Git store in `workbench/snapshots`, named by a hash of its path, which uses the folder as its work tree. A copy is a tree kept by `refs/turns/<turn>/before` or `after`; the refs are the only record. A turn that changed nothing drops its refs. Work on one store is serialized.

- **Which files.** `git ls-files --cached --others --exclude-standard` in the person's repository, or in the store where there is none, plus what the store already has. Nested repositories, submodules and files behind a link are left out. A file over 10 MB is recorded only by size and time, as an entry Git never looks up.
- **Limits.** 50,000 files and 2 GB. The turn waits at most 10 seconds and then starts with `snapshot: 'missing'`; the copy goes on for up to a minute so the next one is quick. The copy after a turn does not hold it up: the turn ends, and an undo or the next turn waits its turn at the store. A folder over a limit is not tried again until a restart. Home and the folders above it are never copied.
- **Planning** (`agents/undo.ts`). The files changed between the copies of the turns gone back over, that still differ from before the first. A file whose state is not what the last of those turns left, or that changed between them, was edited by the person. One that another thread's turn changed is that thread's; when both ran at once, what each agent reported decides.
- **Undo** (`service/undo.ts`). `previewUndo` returns each file with a `version`. `undoTurns` is refused if any picked version differs by then, if an agent works in the folder or if a Git action runs there. The state before and after is kept as `refs/undo/<thread>`, each file is written beside itself and renamed, and a failure changes back the files before it. `redoTurns` needs the undone files to be as the undo left them.
- **Record.** `turn.undone` lists the files undone of a turn, and `session.undone` the last undo. The next message clears `session.undone` and puts it before the prompt the agent gets; the saved message stays as typed.
- **Cleanup.** Refs of turns and threads that no longer exist go at launch and after a deletion, and a store with none left is deleted. Launch skips this if the threads could not be read. `git gc --auto` runs after a turn. Copies do not move with a thread to another Mac.

## Model picker

Claude Code models, effort levels, modes and commands come from the SDK's `initializationResult()` on a query whose prompt never yields, so nothing is sent to the model and no session is saved. Grok Build lists models and their effort levels in its `initialize` response. The `listAgentModels` IPC operation serves all three agents and routes Codex previews to App Server. A connected thread uses its current session options when available. The live adapter revalidates choices and waits for confirmation before sending a prompt. [ACP session options](https://agentclientprotocol.com/rfds/session-options)

## Settings

The renderer persists sidebar visibility and divider widths with the existing Zustand store. The service owns provider settings in a versioned JSON file in the desktop profile. The service validates the file, serializes changes and replaces it atomically. Provider settings resolve launch environment overrides over saved executable and model settings. Saving local model settings publishes enabled, configured models to the workbench. Local provider enablement persists independently of the model and port and defaults to enabled for existing settings. Each native turn captures the current adapter, including the loopback port. Native threads can continue when their original model is configured. External agent enablement is saved separately from executable paths. Missing enablement values default to enabled. Saving an enablement or executable path change updates adapter availability and model discovery in the running app. Changing paths replaces the factory for new connections, refreshes model catalogs, and preserves existing connections. Disabling a provider cancels its model discovery and previews, blocks new requests, and allows current conversation turns to finish. The Settings route uses typed operations for display and live provider updates. An unreadable settings file is preserved.

Provider setup (`setup/provider-setup.ts`) runs in the service. The renderer names a provider and nothing else; install commands, login and status arguments and version and download URLs are constants in the service. `getSetup` reports each provider from executables on disk, the agent's own version and status commands (reused for 30 seconds) and a one-second loopback probe, and reconnects agents whose executable appeared or disappeared. One install, sign-in, update queue or model download runs at a time and outlives the page that started it, so the renderer polls `getSetup` while one is active. `getProviderUpdates` returns what the last version check found without running anything, for the rail. Ollama downloads stream through its local `/api/pull`.

## Native models

The same turn controller drives native model threads. The service connects directly to configured loopback endpoints. Ollama streams newline-delimited JSON and LM Studio streams Chat Completions events. Each adapter translates its protocol into the native loop's streamed text and typed tool requests. A configured model name enables its provider in the existing picker. The native loop assembles recent completed turns, checks capability and bounds generation and context. It prepares eligible tool definitions from the session tool registry, validates requests and authorizes each call through the same one-time approval UI used by external agents. Invocation uses the installed extension's supervised process. Restart rebuilds native context from saved user and assistant text when the same model is configured. A switched agent starts a fresh context.

## Shared agent tools

Native adapters invoke the [session MCP registry](mcp.md) directly. Codex receives the loopback MCP configuration in the thread request, and Claude Code in the SDK's `mcpServers` option. The ACP adapter supplies a loopback MCP endpoint during session creation or reconnection when the provider advertises HTTP MCP and eligible tools are available. Without managed MCP servers the endpoint offers only Yokai's own tools; [MCP servers](mcp.md) have limits of their own. It checks the registry again when listing tools and dispatching calls. Each response allows up to 64 calls, or 12 for a local model. Calls made together ask one at a time and then run together. Pending work is cancelled when the prompt ends or the connection closes. Browser tools have limits of their own: 100 calls in a turn, run one after another. The renderer uses the existing conversation and approval contract.

The `thread_` tools (`agents/thread-tools.ts`) give a thread with a project its other threads. `thread_list` and `thread_read` answer from the sessions in memory, and `thread_search` from the index behind Search, where the project is a condition of the query, so that other projects take no place among its 12 results. `thread_read` returns the newest turns that fit the result limit, with the number to read on from; a turn too long for one result is cut. Its text is what a [change of agent](#agent-sessions) hands over. `sessions.ts` gives each turn the threads it may see. Nothing is asked.

Yokai adds two tools of its own that ask for no approval: `show_html`, which draws a page in the reply, and `yokai_docs`.

`yokai_docs` (`apps/desktop/src/agents/yokai-docs.ts`) answers questions about Yokai from the Markdown files in `docs/`. It takes a `query`, a `page` such as `user/worktrees.md#merge-the-work`, or neither for the list. The files are read once, on first use, split at their headings and indexed in an in-memory SQLite FTS5 table. User pages rank above the rest, and the decision log and roadmap below. A long section returns the paragraphs that match, and a long page its list of sections, within the caller's result limit. It finds the folder relative to its own compiled file, since Yokai runs from its source folder; a packaged build would have to include `docs/`.

## Local projects

The service owns the project registry. It resolves directories from the native picker and stages their opaque IDs for the New project form. Saving persists the entered name, stable IDs, canonical source paths and optional environment in the workbench database. A thread has one optional project ID. The service revalidates every registered root before starting a project thread. The first root is the working directory and ACP session cwd. Grok Build receives additional roots as `--add-dir` launch flags and in the session's rules. Codex receives all roots in `runtimeWorkspaceRoots`. Claude Code receives additional folders in the Agent SDK's `additionalDirectories` option. Removing a project clears the thread associations while existing processes retain their launch configuration.

## Third-party integrations

GitHub and GitLab requests are [built in](git-providers.md). Every other service connects as an [MCP server](mcp.md).

## Project skills

The composer lists direct `.agents/skills/<name>/SKILL.md` entries from the selected project's registered source folders. The service resolves the project and folder UUIDs and reads only the selected skill file. The renderer previews the returned text and inserts it into the existing draft on request. The normal send path carries the edited text to the current agent and stores it as a regular turn.

## Open work

The new thread page asks for two things about a project, each with only a `projectId`, and shows each as it arrives. `readOpenWork` counts the changed files and lines in its folders and says whether the dev server of its first folder failed; only numbers leave the service. `readFailedRequests` asks the Git host ([contract](git-providers.md#contract)). Without a project, the window asks for the five worked on last, as every read starts Git and may contact a host.

## Dev server

`DevServers` (`terminal/dev-servers.ts`) runs a project's saved command, `environment.devServer`, once for each folder its threads work in, so the key is the project and the thread's first folder. `service/dev-servers.ts` finds that folder and command for a thread. The contract has `readDevServer`, `startDevServer`, which also restarts, and `stopDevServer`, each with only a `sessionId`, and an event without content, `devServerChanged`, after which a window reads the state again.

- **State.** `stopped`, `starting`, `running` or `failed`. The first address of this computer in the output (`localLinks` in the contract) makes it running and is its `url`. Without one it counts as running after 10 seconds. An exit with a code is a failure, unless Yokai or Ctrl+C ended it.
- **Output.** It is a terminal in the reserved slot `server`, so it uses the terminal's operations, event and view. Every thread that opened it is sent it. A new start clears the screen in the same sequence of events.
- **Port.** In a worktree `PORT` is a free port, kept from one start to the next. In Local it is unset.
- **Ending.** The process group gets SIGTERM, then SIGKILL after 3 seconds, and the next start waits until the group and its port are gone. A server is stopped with its worktree, its command, its last thread and the service.

## Terminal

`Terminals` in the service owns the shells, one per thread and slot, started through `node-pty`. The contract has `openTerminal`, `writeTerminal`, `resizeTerminal`, `clearTerminal` and `closeTerminal` and one output event. Each event carries a sequence number, and opening a running terminal returns its buffered output with the latest number, so a view that subscribes before it opens misses and repeats nothing. Output is batched every 12 ms, and the shell is paused while more than 64 KiB waits. The renderer draws with xterm.js. `clearTerminal` empties the buffer and every view, and asks the shell for its prompt only when nothing runs in it.

**What a shell reports.** `terminal/shell-hooks.ts` starts zsh and bash with a small hook that prints a private sequence, OSC 6973: `C;<command>` when a command starts and `D;<code>` before each prompt. It travels in the output, so replay carries it and there is no other channel. zsh gets it through `ZDOTDIR`, whose `.zshenv` puts the person's own back before anything of theirs runs. bash, from 4.4, gets it through `PROMPT_COMMAND`, and still reads its login files. A command left out of history is not named. The hook files are in `workbench/shell` in the app profile and written each time a shell starts. In the renderer, `features/terminal/shells.ts` follows every shell of the window for tab names and failures, since a tab that is not shown has no view.

**Output in a message** is a text attachment with a `terminal` note of its command and exit code (`agents/terminal-attachment.ts`). The agent is told where it came from. The thread keeps its last 32,768 characters, unlike any other file.

## Packaged app

`Yokai.app/Contents/Resources` keeps the parts where the code finds them from source: `app` (the compiled code and its production packages), `web/dist` beside it, and `docs`. Nothing is in an asar archive, since the service, the terminal helper and native modules run from files. `bin/yokai` starts the app's own program as Node with the command's script, and follows a link to itself. The background service installed by it runs that same program.

Electron's `RunAsNode` fuse must stay on: the service and the command depend on it. The bundle id is `com.yokai.app`; macOS keeps permissions by it, so it should not change.

## Later milestones

The Browser tab of the web preview shows fixture content. In the desktop app it is [a live page](#browser). The service owns upstream MCP clients.

## Browser

Electron main owns the web pages (`main/browser.ts`). Each is a `WebContentsView` over the window, known by its thread and its tab (`browser` to `browser-8`), in one session, `persist:yokai-browser`. The service holds none of it.

- **The workbench** reaches pages through `browserActions` in the contract, which main answers itself and checks as it checks every other call. It sends the place a page should take and is sent the page's state. A view is drawn above the whole workbench, so while a menu, a dialog or the moving pane has to be over it, `use-placement.ts` puts a picture of the page there and takes the view away. The address and title of each open page are kept in `workbench/browser-pages.json` (`main/saved-pages.ts`). After a restart `listPages` names the tabs, and `openPage` loads a page when its tab is first shown. A tab waiting to load is not free for an agent to take.
- **Agents** use the `browser_` tools of the Yokai MCP server (`agents/browser-tools.ts`): open, read, click, type, scroll, picture, size, console and requests. Requests come from the browsing session's `webRequest` events, without headers or bodies, for the page that is open. `sessions.ts` adds the sites the thread may use, and `Host.browse` takes one action to main. Main answers `blocked` for a page on any other site, before anything of it is given to the agent, and the tool then asks the person. A click that led to another site is not made again after the answer.
- **In the page**, reading and finding elements run as scripts in an isolated world (`page-script.ts`), and clicks and keys go through `webContents.debugger`, so a page gets real input and the workbench keeps the keyboard. They work on a page that is not on screen too.
- **Sizes** are Chromium's device emulation, set through the debugger, as Electron's own `enableDeviceEmulation` ignores the viewport tag. The workbench gives the page's place the size's shape, and main lays the page out at the size's own width and scales it to that place. Emulation ends when a page moves on, so it is set again after each navigation, and an agent's clicks are scaled to match. A phone and a tablet are also Android devices to the page (`touch-device.ts`): touch, no hover, the user agent and `navigator.userAgentData`, set through the debugger. Those last as long as it is attached, so `release` keeps it while a page has such a size. The mouse points instead of touching while an element is picked. The viewport tag counts there, as on a phone, so a page may be laid out wider than its size and drawn smaller: `locateScript` and the picker say how much.
- **Picking** (`element-picker.ts`) uses the DevTools protocol's inspect mode, which takes the click before the page does. The element travels as an image attachment with an `element` note, which `sessions.ts` gives the agent as a text attachment beside the picture.
- **Errors** (`page-errors.ts`) are what the page logged as errors and its failed requests, each distinct one once, up to 50. The page's state carries only their number, so a page that repeats itself sends nothing, and `pageErrors` reads them. Chromium's own log line for a failed request is skipped, as the request says more. Vite's `hot updated` line removes the errors that name the file it replaced, except the one that follows a `Failed to reload`. In a message they are a text attachment with `errors`, which only the workbench uses; `readDevServerOutput` gives it the dev server's, failed or running.
- **The pointer** (`agent-pointer.ts`) is a small view of its own over the page. It is not in the page or in the pictures an agent takes, and mouse input on it goes to the page below.

Without a window, as when Yokai runs headless, agents are not offered the tools. Paired devices and threads on another Mac have no Browser tab. An agent working for a paired device uses the window of the Mac it runs on.
