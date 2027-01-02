# Decision log

## Use MCP for third-party tools

Keep one service-owned invocation and approval path across the native loop and external agent bridge. Third-party servers use [MCP](mcp.md). GitHub and GitLab pull requests are [built in](#git-providers-built-in-extensions-removed-december-29-2026). This supersedes earlier plans for a public extension SDK, which older entries below still describe.

## Confirmed scope

Yokai is a clean-slate, general-purpose desktop harness with a public extension platform. The same SDK must serve first-party and third-party extensions. Milestone 1 delivers Electron and React, typed and validated IPC, a supervised extension process, commands, views, tools, and a working sample. Local Claude Code, Codex CLI and Grok Build (formerly Cursor) agent integrations, direct model support, and Jira/GitHub/GitLab workflows remain product requirements for later milestones.

## Milestone 1 decisions

- Separate the independently built web workbench, desktop host, shared workbench contract and UI library. Keep the extension core and host within desktop, and the public SDK independent.
- Extensions first ran in Electron utility processes; since [The Yokai service](#the-yokai-service-december-23-2026) they are forked Node processes. Use a small versioned request/response protocol over the process channel. Extension authors depend on SDK v1. Its public version is independent of the private RPC version.
- Use explicit trust for built local folders and in-memory installation state. The required SDK version is a manifest integer. Namespaced declarations also serve as activation triggers on first access, so separate activation-event strings and capability declarations are deferred.
- Use declarative views with text and extension-owned command buttons. Manifest metadata describes views and tools. SDK registration attaches the implementation during activation. Both sidebar and main contributions open in workspace tabs.
- Build the renderer with Vite and serve only built assets over Electron's custom scheme. This slice has a build-and-run development loop. Packaging and live reload remain open.
- Electron 45.8.3 uses a 1024 px PNG of the toolbar's Yokai mark for the [window icon](https://www.electronjs.org/docs/latest/api/base-window) and the [macOS Dock icon](https://www.electronjs.org/docs/latest/api/dock#dockseticonimage-macos) at runtime. The eyes are opaque to preserve contrast on light desktops.

- Treat the right sidebar as route-owned UI. Home supplies a pane of tabs that open on request: Files, and Browser in the web preview. A thread saves which are open. Extensions, Tools and contributed views use the full remaining workspace. The browser and file previews use fixtures.

## Dependency API checks

- Workbench motion uses the existing React and browser animation APIs. The installed `@ui-sdk/react` 0.1.0-beta.26 component guides document `--collapsible-panel-height`, `--accordion-panel-height`, `--tree-group-height`, the `--segmented-control-indicator-*` variables and the popup and panel starting and ending style attributes. The SDK owns mounting, focus and dismissal. Only the presentation changes.

Versions resolved in `pnpm-lock.yaml` are the reproducible baseline. Development was verified with Node.js 26.15.1 and pnpm 12.31.0. CI and releases use Node.js 24.

- Parse agent Markdown with `@pierre/words` 0.3.0, the WebAssembly parser T3 Code uses, with CommonMark, GFM and its own math drawn as SVG. Its HTML is read with `hast-util-from-html` 2.1.0, cut down with `hast-util-sanitize`, highlighted with `lowlight` and turned into React elements with `hast-util-to-jsx-runtime`. Compiling it needs `'wasm-unsafe-eval'` in the workbench policy. It gives no source positions, so the word fade counts characters. Open web links through a validated desktop action on click. Diagrams use `mermaid` 13.0.0 in a page of their own, and a thread of 30 turns or more is virtualized with `@tanstack/react-virtual` 3.15.7. [Words](https://diffs.com/docs#words)

- Electron 45.8.3. Verified the sandboxed preload, context bridge, invoke handlers, frame checks, utility process messaging and exit events, secure standard scheme protocol handling, and native dialogs. The Electron package downloads the matching binary on demand. [Security](https://www.electronjs.org/docs/latest/tutorial/security) · [Context bridge](https://www.electronjs.org/docs/latest/api/context-bridge) · [IPC](https://www.electronjs.org/docs/latest/api/ipc-main) · [Utility process](https://www.electronjs.org/docs/latest/api/utility-process) · [Protocol](https://www.electronjs.org/docs/latest/api/protocol) · [Dialogs](https://www.electronjs.org/docs/latest/api/dialog) · [Installation](https://www.electronjs.org/docs/latest/tutorial/installation)
- Use built-in `node:sqlite` for workbench data, first in Electron main and now in the service. Electron 45.8.3 on macOS bundles Node 24.24.0 and SQLite 3.54.1 with FTS5. Checkpoint and search indexing run synchronously. Their cost grows with the saved transcript size. [Node 24 SQLite API](https://nodejs.org/docs/latest-v24.x/api/sqlite.html) · [SQLite FTS5](https://sqlite.org/fts5.html)
- React and React DOM 19.3.1, Vite 8.4.6, and TypeScript 6.0.3. Verified React root mounting, Vite static builds and Node runtime requirements, and strict TypeScript compilation. [React](https://react.dev/reference/react-dom/client/createRoot) · [Vite](https://vite.dev/guide/) · [TSConfig](https://www.typescriptlang.org/tsconfig/) · [pnpm workspaces](https://pnpm.io/workspaces)
- Zod 4.6.7, Ajv 8.21.0 and semver 7.8.6. Use strict data schemas and structured parsing errors, compile synchronous draft-07 tool schemas and validate manifest release versions. [Zod](https://zod.dev/api) · [Ajv](https://ajv.js.org/json-schema.html) · [node-semver](https://github.com/npm/node-semver)
- Use ESLint 10.17.0 flat config with typescript-eslint 8.79.0, Node's built-in test runner and child-process APIs for core checks, and Playwright Core 1.66.1 for the Electron smoke test. [ESLint](https://eslint.org/docs/latest/use/configure/configuration-files) · [typescript-eslint](https://typescript-eslint.io/getting-started/) · [Node test runner](https://nodejs.org/api/test.html) · [Node child processes](https://nodejs.org/api/child_process.html) · [Playwright Electron](https://playwright.dev/docs/api/class-electron)
- Use TanStack Router 1.172.1 with hash history, TanStack Query 5.109.0 for revisioned async data and Zustand 5.1.1 for layout state. Axios 1.22.0 reads static browser-preview fixtures. [Router](https://tanstack.com/router/latest/docs/guide/history-types) · [Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-options) · [Zustand](https://zustand.docs.pmnd.rs/reference/apis/create) · [Axios](https://axios.rest/pages/advanced/create-an-instance)
- Use UI SDK React and Core 0.1.0-beta.26, Tailwind CSS 4.3.5 for shared grayscale styling, and Storybook 11.1.2 with its React and Vite framework. UI SDK React components stay in the UI package. The workbench and Storybook each load the UI SDK Core layer declaration before Tailwind and import its defaults into Tailwind's components layer. [UI SDK React](https://ui-sdk.dev/docs/react/installation) · [Tailwind Vite integration](https://tailwindcss.com/docs/installation/using-vite) · [Storybook React and Vite](https://storybook.js.org/docs/get-started/frameworks/react-vite)

- Use Lucide (`lucide-react` 1.98.0) for every workbench glyph, replacing Solar. The UI package maps each named export to one Lucide icon, which inherits the text color, and draws it at 1.5 px rather than Lucide's 2 px to keep the weight the layout was designed around. Named imports keep unused icons out of the bundle. The small control-mark masks in `src/glyphs/` are Lucide's check, chevron, minus, plus and x at 2 px. Lucide has no brand marks, so GitHub, GitLab and Jira keep their own, provider logos remain brand images, and file types stay Catppuccin. The Yokai mark is one inline SVG path that takes the text color. [Lucide icons](https://lucide.dev/icons/)

- Use the installed UI SDK React Input and Switch parts for the project name and immediate layout settings. Confirm label, description and keyboard behavior against the versioned package docs and the workbench tests. Preserve the app's grayscale palette and adopt Grove's grouped tool layout. [UI SDK Input](https://ui-sdk.dev/docs/react/components/input) · [UI SDK Switch](https://ui-sdk.dev/docs/react/components/switch)

## Milestone 2 mock session decision

The first Milestone 2 slice uses a bounded in-memory session snapshot over the existing Electron IPC bridge. Stop and approval target a specific active turn. Approval applies only to the simulated action. The mock adapter uses abortable Node promise timers. [Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc) · [Node promise timers](https://nodejs.org/api/timers.html#timers-promises-api)

The history slice adds a versioned JSON checkpoint under the Electron profile. Node 24 supports flushed file writes before atomic replacement. Electron’s single-instance lock serialized writers for a profile; the service's own profile lock now does. An unreadable history file is preserved and leaves new threads in memory with a visible warning. [Node file writes](https://nodejs.org/docs/latest-v24.x/api/fs.html#fspromiseswritefilefile-data-options) · [Electron single-instance lock](https://www.electronjs.org/docs/latest/api/app#apprequestsingleinstancelockadditionaldata)

Superseded by Grok Build replaces Cursor, below: Cursor CLI is the first external provider. Use the official TypeScript SDK `@agentclientprotocol/sdk` 2.16.1 on its stable ACP v1 entry point. The adapter uses the SDK's validated stdio transport, negotiates the version before opening a session, accepts text chunks, and maps approvals to the original ACP option IDs. Cursor CLI `2026.10.01-e373342` verified the live handshake. [ACP TypeScript SDK](https://agentclientprotocol.github.io/typescript-sdk/) · [ACP Prompt Turn](https://agentclientprotocol.com/protocol/v1/prompt-turn) · [Cursor ACP command](https://forum.cursor.com/t/not-found-agent-acp/154508/2)

Superseded: Project Cursor threads pass additional workspace roots as repeatable `--add-dir` flags. The installed CLI accepted the flags before `acp`. The composer uses the models reported by ACP session configuration and waits for Cursor to confirm changes. [Cursor multi-root CLI](https://forum.cursor.com/t/support-multiple-workspace-paths-in-cursor-agent-cli/170291/6) · [ACP session configuration](https://agentclientprotocol.com/protocol/v1/session-config-options)

Superseded: New thread model discovery uses Cursor's documented `--list-models` command before the first ACP session. The adapter reads bounded plain-text rows and launches with the selected `--model` argument. A change to the CLI's output format can require a parser update. [Cursor CLI model discovery](https://cursor.com/changelog/cli-jan-08-2026)

On December 14, 2026, Codex moved to the native [App Server](https://developers.openai.com/codex/app-server/) adapter. Verified request and notification types against `codex-cli 0.177.1` with `codex app-server generate-ts --experimental`. Runtime workspace roots, named permissions and background terminal controls depend on that experimental schema. Recheck them when upgrading. The model list exposes effort choices but no context-length selector. Preserve local history and try the original ID on resume. The provider mark comes from the [ACP registry](https://agentclientprotocol.com/registry).

Codex permission presets follow the [Codex sandbox and approval settings](https://developers.openai.com/codex/agent-approvals-security/). Verified `configRequirements/read`, `SandboxPolicy`, `AskForApproval` and `PermissionProfileSummary` against the generated 0.177.1 protocol. Hide Full access if requirements cannot be verified. Reset permission selection on resume and fork.

Gate native planning on the experimental Codex collaboration presets. Checked the [App Server documentation](https://developers.openai.com/codex/app-server/) and Codex CLI 0.177.1 generated types for `CollaborationMode`, `Settings`, `TurnStartParams` and `ThreadItem`. Use `developer_instructions: null` to select the built-in instructions. Treat the final plan item as authoritative because Codex can revise streamed text.

Use [App Server](https://developers.openai.com/codex/app-server/) `turn/diff/updated` snapshots as the source of net changes for Codex. Verified the `threadId`, `turnId` and `diff` fields against the Codex CLI 0.177.1 generated notification type. Keep individual file changes for tool activity and fallback previews.

Use native Codex `thread/fork` with inclusive `lastTurnId` so follow-up turns retain Codex context through the selected reply. Set `excludeTurns` to avoid replaying the transcript and `deferGoalContinuation` to prevent automatic goal continuation. Keep the local transcript prefix for display. Checked the [App Server documentation](https://developers.openai.com/codex/app-server/) and generated Codex CLI 0.177.1 protocol types. Cursor remains on ACP; Claude Code later moved to the Agent SDK (see Claude Code through the Agent SDK).

Superseded by the Agent SDK decision below: Use Claude Code ACP 0.116.0 as the third provider with `CLAUDE_AGENT_ACP_PROTOCOL=v1`. Its tagged source advertises `session/options` and additional directories. It shares the Cursor probe and stable v1 live transport. The explicit protocol setting replaces any value from the launch environment. The provider manages sign-in and permission policy. [Claude Code ACP v0.116.0](https://github.com/agentclientprotocol/claude-agent-acp/tree/v0.116.0) · [ACP session configuration](https://agentclientprotocol.com/protocol/v1/session-config-options)

Store reconnect metadata in history version 2 after a completed turn. Keep the renderer contract limited to the Yokai thread ID and a resumption flag. For ACP, obtain fresh capabilities using SDK 2.16.1 and prefer ACP v1 `session/resume`. Cursor advertises `loadSession` and uses the replaying `session/load` method. Discard replay updates to preserve the recorded transcript and approvals. [ACP v1 session setup](https://agentclientprotocol.com/protocol/v1/session-setup)

## Milestone 3 native model decision

Use a thin typed adapter over Ollama's HTTP API for the first native provider. The existing Node HTTP client keeps requests on loopback, supports cancellation, and reads bounded NDJSON without a provider SDK dependency. Ollama exposes tool capability through `/api/show`, while `/api/chat` streams text and structured calls. Native execution uses the same extension registry and side-effect policy as the Tools page, with additional per-call user approval. [Ollama model details](https://docs.ollama.com/api-reference/show-model-details) · [Streaming](https://docs.ollama.com/api/streaming) · [Tool calling](https://docs.ollama.com/capabilities/tool-calling)

Use LM Studio as the second native provider. The adapter shares the bounded loopback transport with Ollama and translates Chat Completions server-sent events, including tool call IDs and split argument strings. Model catalog metadata gates tool exposure per configured LM Studio model. The extension registry remains the execution and validation path. [LM Studio Chat Completions](https://lmstudio.ai/docs/developer/openai-compat/chat-completions) · [LM Studio tool use](https://lmstudio.ai/docs/developer/openai-compat/tools)

Use the official MCP TypeScript SDK `@modelcontextprotocol/sdk` 1.32.3 for a stateless Streamable HTTP server with JSON responses. ACP v1 provides the HTTP URL and authorization header on session setup after capability negotiation. One loopback listener and bearer token belong to one ACP connection, including a fresh pair on reconnection. The bridge uses the existing draft-07 schema and extension worker instead of adapting tools to a second registration API. [MCP TypeScript SDK server](https://ts.sdk.modelcontextprotocol.io/server) · [ACP v1 session setup](https://agentclientprotocol.com/protocol/v1/session-setup)

Use `@napi-rs/keyring` 2.1.3 `AsyncEntry` in the backend, now the service, to store extension bearer tokens in macOS Keychain. Use the built-in AppleScript hidden-answer dialog through `osascript` for credential entry. Keep secrets out of process arguments and the workbench bridge. The command SDK receives bounded JSON over the existing worker lifecycle. This first slice provisions bearer tokens manually and targets the verified macOS desktop environment. [Keyring package](https://www.npmjs.com/package/@napi-rs/keyring/v/2.1.3) · [macOS hidden text input](https://developer.apple.com/library/archive/documentation/LanguagesUtilities/Conceptual/MacAutomationScriptingGuide/PromptforText.html)

## Milestone 4 GitHub pull request read

Use GitHub REST's Get a pull request endpoint with JSON and unified diff media types. This slice uses GitHub’s documented default API version, `2022-11-28`. The read token is scoped to Pull requests read permission for the selected repository. Fetch metadata on both sides of the diff request and reject a changed head or base SHA. This detects observed changes across requests. It does not give the REST sequence snapshot isolation. The extension applies no patches, creates no review and performs no external write. [GitHub pull request endpoint](https://docs.github.com/en/rest/pulls/pulls?apiVersion=2022-11-28#get-a-pull-request) · [GitHub API versions](https://docs.github.com/en/rest/about-the-rest-api/api-versions)

## Milestone 4 Jira issue read

Use Jira Cloud REST v3’s Get issue endpoint at the Atlassian gateway. The manual tool accepts a Cloud ID and issue key, requests `summary,status,description` with `updateHistory=false`, and displays the canonical issue key returned by Jira. The credential broker permits the manifest’s fixed query and JSON media type. Jira Cloud bearer credentials use the existing macOS Keychain flow. The extension converts common Atlassian Document Format structures to plain text. Jira Data Center and site-specific custom fields remain outside this slice. [Get issue](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-get) · [ADF structure](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/) · [Jira Cloud service-account tokens](https://support.atlassian.com/user-management/docs/manage-api-tokens-for-service-accounts/)

## Milestone 5 project skills

Adopt the project-local `.agents/skills/<name>/SKILL.md` convention. The first slice lists up to 64 skills and previews one UTF-8 file at a time. The required user action is insertion into the normal editable draft. Yokai uses the directory name for selection and leaves the complete file visible as text, including front matter. Raise the prompt limit from 500 to 8,192 characters and keep sent skills in the existing transcript format. [Agent Skills format](https://agentskills.io/specification) · [Client discovery guidance](https://github.com/agentskills/agentskills/blob/main/docs/client-implementation/adding-skills-support.mdx)

## Conversation activity

Conversation Activity uses structured tool and plan notifications from the pinned ACP v1 SDK 2.16.1 and execution status reported by Yokai’s shared tool runner. The activity panel uses the UI SDK React 0.1.0-beta.26 Collapsible. SQLite retains bounded approval decisions, tool input and output, edit diffs with their expanded context, and the subagent log. Plans and approval arguments stay in memory. [ACP tool calls](https://agentclientprotocol.com/protocol/v1/tool-calls) · [ACP agent plan](https://agentclientprotocol.com/protocol/v1/agent-plan)

Use Lowlight 3.3.0 with every highlight.js grammar for Files previews and diffs. Select the language from the file's name or ending and render tokens as text. A diff highlights each side as a whole file, so a comment or string that spans lines keeps its colour. Unknown formats use plain text. Colours are Catppuccin Mocha, shared with code blocks in replies. [Lowlight](https://github.com/wooorm/lowlight)

Read uncommitted changes with the installed Git's plumbing commands rather than a bundled Git library or `git status` and `git diff`, which can run a repository's configured programs. Verified with Git 2.54.0 on macOS; `diff-index` runs clean filters, so the repository's filters are emptied through `GIT_CONFIG_COUNT`. [diff-index](https://git-scm.com/docs/git-diff-index) · [ls-files](https://git-scm.com/docs/git-ls-files) · [environment config](https://git-scm.com/docs/git-config#Documentation/git-config.txt-GITCONFIGCOUNT)

Draw file and folder icons from `@iconify-json/catppuccin` 1.2.17 (MIT, [Catppuccin for VS Code](https://github.com/catppuccin/vscode-icons) packaged by Iconify), in its own colours. Yokai maps names and endings to icons itself and inlines only markup from that pinned package. [Iconify JSON sets](https://iconify.design/docs/icons/icon-set-basic.html)

## Conversation context

Use the existing Ollama chat and LM Studio Chat Completions requests for rolling summaries. Local input-limit recovery recognizes explicit context errors and retries only before reply text or tool execution. ACP SDK 2.16.1 exposes JSON-RPC request errors and Codex App Server reports failures on completed turns. ACP’s max-tokens stop reason can indicate an output limit, so use explicit context-window errors to trigger external recovery. [Ollama chat](https://docs.ollama.com/api/chat) · [LM Studio chat completions](https://lmstudio.ai/docs/developer/openai-compat/chat-completions) · [ACP prompt turn](https://agentclientprotocol.com/protocol/v1/prompt-turn)

## Provider setup

Superseded by Vendor install scripts, below: Yokai installed only `@openai/codex` 0.177.1 through npm and showed the other installers as commands to copy.

## Vendor install scripts

On December 16, 2026, at the project owner's request, one-click Install runs each vendor's official script for all four agents. npm was the alternative and covers only some of them in the form the vendors support. The trade-off is that Yokai runs unpinned remote code; see SECURITY.md. The `qwen3:4b` Ollama model is still downloaded through [`/api/pull`](https://docs.ollama.com/api/pull), and Ollama and LM Studio are download links.

Updates are reported and never applied automatically. They use each CLI's own `update` command, which keeps the method that installed it. Version sources, read that day: `https://downloads.claude.ai/claude-code-releases/latest`, `https://releases.openai.com/codex/channels/latest` (`tag_name`), `https://x.ai/cli/stable`, and the version named in `https://cursor.com/install`. None of these is a documented API, so a changed format shows as a version that could not be checked. Sign-in states were checked signed in and signed out with `claude` 2.1.332 and `codex-cli` 0.177.1 and `grok` 1.0.112, and signed in with `cursor-agent` 2026.12.15.

Not verified: a real install, sign-in or update started from Yokai.

## Grok Build replaces Cursor

Partly superseded by Cursor over ACP, below: Cursor is a provider again and saved `cursor` data is no longer rewritten.

Cursor's CLI is now Grok Build. On December 16, 2026 the Cursor adapter became the Grok Build adapter: provider ID `grok`, executable `~/.grok/bin/grok`, override `YOKAI_GROK`. Saved threads move to `grok` with their transcripts, without Cursor's session or model. A saved `cursor-agent` path is dropped and the provider's on/off switch carries over.

Checked against the [xai-org/grok-build source](https://github.com/xai-org/grok-build) on `main`, and the handshake against an installed, signed-out `grok` 1.0.112:

- Launch is `grok --no-auto-update agent --no-leader stdio`. `--no-auto-update` belongs to `grok`; agent options go after `agent`.
- `initialize` advertises `cached_token` and `xai.api_key` when usable, and lists models in `_meta.modelState`. That field is an extension, so model discovery fails with a message if it goes.
- Model and effort are standard session config options. A draft takes its effort levels from `modelState`.
- 1.0.112 advertises image and embedded-context prompts, `session/resume`, `session/load` and HTTP MCP.
- Permission requests offer one `allow_once` and one `reject_once` option to a client that names no client type.

## Grok Build feature parity

On December 16, 2026 the adapter gained questions, plan approval, a mode picker, effort on new threads, steering, forking, subagent and background work, a turn diff, a usage meter and multi-folder projects. Grok's extensions are prefixed `_x.ai/` on the wire. They are not part of ACP and can change with any release, so each reply is validated and a missing one costs only that feature.

- `grok --add-dir <dir>` goes before `agent`. It does not tell the model about the folder, so the folders are also named in `_meta.rules`.
- `session/new` and resume take `_meta.yoloMode` and `autoMode`; `_x.ai/yolo_mode_changed` switches them mid-session and `session/set_mode` enters and leaves plan mode.
- Grok sends no `usage_update`. Context use is `_meta.totalTokens` on the prompt response against the model's `totalContextTokens`; cost is `usage.costUsdTicks`, 10,000,000,000 to the dollar.
- A fork point is the last `prompt_index` of `_x.ai/rewind/points`. An interjection adds none.
- `_x.ai/interject`, `_x.ai/task/kill` and `_x.ai/subagent/cancel` wrap their reply in `result`; `rewind/points` and `session/fork` do not.
- A rate limit and a used-up allowance are both JSON-RPC error -32003.
- The turn diff is built from the diffs on edit tool calls. `_x.ai/hunk-tracker/get-hunks` returned nothing in agent mode.

Checked against a signed-in `grok` 1.0.112 through the built adapter: model and effort preview, a question and its answer, the usage reading, a fork point, forking, switching among the three modes, the hidden permission commands. Checked against the same CLI with direct requests only: approvals, extra folders, steering, edit diffs, subagent and background notifications, the plan request and the stop replies. Recorded edit messages from that CLI were replayed through the diff builder and the patch parser. Not checked live: Yokai's own tools over HTTP MCP, stopping a running subagent or background command, approving a plan, and steering through the built adapter. The free allowance for the account ran out during the check.

A background task that finishes and wakes Grok between Yokai turns updates the activity list, but that unprompted reply is not shown.

## Cursor over ACP

On December 16, 2026 Cursor was added again, beside Grok Build. The product is now named Grok Build and calls `cursor-agent` the [legacy CLI](https://docs.grok.com/build/agents-window/cloud-agent/self-hosted/worker-reference), but it is still distributed, and the [ACP registry](https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json) lists it as Cursor, release 2026.12.14, started with `cursor-agent acp`. Cursor's ACP documentation page now redirects to Grok Build's, which describes only `grok`.

The protocol details first came from Yokai's earlier Cursor adapter and from open-source clients, chiefly [niradler/orc](https://github.com/niradler/orc/pull/617) and [mrmans0n/alas](https://github.com/mrmans0n/alas/issues/1362). Release 2026.12.15-99da7c2 was then installed with Cursor's script and its ACP code read:

- It reads the stored login when it starts. `authenticate` opens a browser only when there is none, so Yokai never calls it.
- It offers `session/load` and `session/list`, HTTP MCP and images, with no embedded context and no session delete.
- `cursor/list_available_models` returns every model with its settings and creates no session, so discovery uses it. Choosing a model in a session saves it as Cursor's own default; listing does not.
- A Thinking on/off switch shares the `thought_level` category with effort, so an option named for effort is preferred.
- The `cursor/` request and reply shapes match what Yokai sends. The checklist, task and image messages arrive as requests.
- A permission request carries a title, a kind and sometimes a diff, never the input. Deletes are reported as edits.

Then run signed in, in throwaway folders:

- A folder not trusted in Cursor is refused with "Workspace Trust Required". Trust lets the project's own permission rules, hooks and MCP servers load, so Yokai passes `--trust` only once the person has agreed ([Folder trust](#folder-trust)).
- Project files were written and edited without a permission request. A command off the allowlist and a delete asked. A delete is requested as an edit, so Yokai keeps the tool call's `delete` kind and Accept edits still asks.
- Approving a plan does not leave Plan mode, so Yokai switches to Agent when that turn ends.
- Text before and after a tool call arrives with no break, so Yokai adds one.
- Replies, the checklist, model, effort and context settings, and resume through `session/load` worked.
- With the default model, Cursor offered no question tool and asked in its reply text. The question card is tested only against the fake.

Later the same day Q&A mode, subagent activity, changed files and generated pictures were added, from the same release's code and then tried signed in:

- Ask mode (`ask`) refused to create a file. Yokai calls it Q&A, as **Ask** is an access level.
- With the `subagents` capability a subagent was announced on the parent session, worked on its own and completed. The description on the parent's Task call titles its row, as the announcement carries only the full prompt. A turn waits for background subagents, and a subagent cannot ask the person a question. ACP SDK 2.12.1 rejects the two new update kinds, hence the rename in the transport.
- `cursor/generate_image` gave the full path of a JPEG saved under `~/.cursor/projects/<folder>/assets`.
- Completed edit calls carry the whole file before and after. A command's changes carry nothing, so they are missing from **Changed files**.
- A subagent's own web request for approval was not seen live; it is tested against the fake.

## Claude Code through the Agent SDK

Move Claude Code from the ACP bridge to `@anthropic-ai/claude-agent-sdk` 0.3.358 with `@anthropic-ai/sdk` 1.25.0, so it is native like Codex. One streaming-input `query()` per thread drives the installed `claude` (`pathToClaudeCodeExecutable`), so the sign-in, settings and permissions stay the person's. The SDK's per-platform binary packages are in `ignoredOptionalDependencies`, so only the installed CLI runs. `YOKAI_CLAUDE` replaces `YOKAI_CLAUDE_ACP`, and a saved `claude-agent-acp` path is dropped. Verified against Claude Code 2.1.332 before building: steering with `priority: 'next'` joins the running turn; a thread started over the ACP bridge resumes under the same session ID with its context; background tasks are listable; the SDK reports no live command output because the bridge also sent it only to clients that asked for terminal output. Not verified live: that a fork point recorded from a streamed reply matches the saved transcript, and that results list steered message IDs. Open: Anthropic's terms on subscription use from a third-party app. [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)

## Terminal

The terminal is a right pane tab rather than a bottom panel, chosen by the project owner. It is for the user only; that was confirmed in [Terminal output in messages](#terminal-output-in-messages-december-30-2026).

Use `node-pty` 1.1.0, `@xterm/xterm` 6.0.0 and `@xterm/addon-fit` 0.11.0, checked against their shipped typings under Electron 45.6.1 on macOS arm64. `node-pty` ships prebuilt binaries for macOS and Windows and builds from source elsewhere; its macOS `spawn-helper` lacks the execute bit, which `apps/desktop/scripts/fix-pty.mjs` sets after install. xterm.js styles itself with `<style>` elements and `style` attributes, which the content security policy blocks. The elements are replaced with constructed stylesheets; the attributes, used for 24-bit color, stay blocked, so shells get `TERM=xterm-256color` without `COLORTERM`. Windows and Linux are unverified.

## Open decisions

Outbound MCP client integration, cross-platform extension credentials, and a headless install of the service still need validation in their respective milestones. OS support beyond the tested macOS arm64 development setup, package distribution, SDK compatibility policy beyond v1, enforceable extension isolation and the connector authentication model remain open. Effect, a custom archive, a marketplace, a workflow DSL and Monaco are deferred.

## One set of access levels for every agent

On December 16, 2026 the per-agent **Mode** lists were replaced by Ask, Accept edits, Auto and Full access, decided in the session manager. This supersedes the earlier choices to offer Codex permission profiles and to leave Claude Code's permission mode to the person's settings. Checked against the `codex-cli` 0.177.1 source and generated schema: `untrusted` asks before every patch (`core/src/safety.rs`), and `turn/start` accepts the `auto_review` reviewer. Run the same day against signed-in CLIs, in empty folders, through the session manager and adapters:

- `codex-cli` 0.177.1: at Ask an edit and a command each reached Yokai and ran once approved, so `untrusted` with `workspaceWrite` works. At Accept edits Yokai answered the edit and the command still asked. At Auto both ran with no card, so `auto_review` works with a ChatGPT sign-in.
- Claude Code 2.1.332 (Sonnet 5.5): the same results at all three levels.
- Grok Build 1.0.112: edits arrive marked as edits with their paths, Yokai answered them at Accept edits, and at Ask an approved edit and command ran. At Auto an edit ran with no card. A command that writes at Auto is unchecked: the account's free usage ran out.
- Grok Build runs `mkdir`, `touch` and read-only commands without asking in its `default` mode (its `22-permissions-and-safety` guide), so Yokai never sees them. Only an `ask` rule changes that, and Yokai does not write agent configuration.

Full access was left to the fake CLIs, as running it would have meant real agents with nothing checked.

## Folder trust

On December 16, 2026, at the project owner's request, Yokai asks before an agent runs in a new folder and passes the answer to each CLI. One answer per folder covers every provider. The backend, now the service, decides when to ask, so every way of starting a thread goes through the question, and main draws it, so the renderer cannot answer it. It was first a native dialog; so that it matches the workbench, it is now a `WebContentsView` with its own page and no preload, whose answer main reads with `executeJavaScript`. A dialog inside the workbench page was rejected because that page could then grant trust itself. The confirmations for extension trust, installs and token removal use the same view. Folder pickers and the hidden token entry stay native. Checked with the installed CLIs in throwaway folders:

- `cursor-agent` 2026.12.15: `session/new` is refused without `--trust` and opens with it. A trust record was written for an `--add-dir` folder too.
- `grok` 1.0.112: `--trust` ahead of `agent ... stdio` records the launch folder. An added folder was not recorded; its documentation says added folders contribute only `deny` and `ask` permission rules.
- `codex-cli` 0.177.1: a project's `.codex` MCP server did not start in a plain read-only thread, and did with `projects.<folder>.trust_level` in the `thread/start` config, with nothing written to `config.toml`. A `workspace-write` `thread/start` records trust in the person's config by itself; Yokai starts threads read-only.
- Claude Code: taken from its security, permissions and Agent SDK documentation, not probed.

Not verified: Grok Build with more than one project folder, and the dialog followed by a real reply from each CLI in the app.

On December 23, 2026 the question began to list what the folder can run (mock `docs/mocks/trust-dialog.html`). Files and formats come from each vendor's documentation, not from running the CLIs:

- One file can serve several agents. Grok Build also loads `.claude/settings.json` hooks and rules, `.mcp.json` and `.cursor/mcp.json` (its bundled guide, `10-hooks.md`, `07-mcp-servers.md` and `22-permissions-and-safety.md`), and Cursor runs Claude Code's hooks ([third-party hooks](https://cursor.com/docs/reference/third-party-hooks)). Either can be turned off there, which Yokai does not read, so rows say *can run*.
- Codex skips a project's hooks until they are reviewed in Codex ([hooks](https://developers.openai.com/codex/hooks)), and the row says so. Its `config.toml` and Grok Build's are shown as written, which avoids a TOML parser.
- Claude Code: [hooks](https://code.claude.com/docs/en/hooks), [MCP](https://code.claude.com/docs/en/mcp) and the helper commands in [settings](https://code.claude.com/docs/en/settings-reference). `.cursor/cli.json` is read by the installed `cursor-agent` 2026.12.15; its allow list was not found in Cursor's current pages.

## Git actions from the window (December 17, 2026)

Writes use the installed Git's porcelain (`add`, `commit`, `switch`, `restore`, `stash`, `pull`, `push`, `revert`) with the person's own config, so hooks, signing and credential helpers behave as they do in a terminal. Reads keep the hardened plumbing above. There is no staging area: a commit takes the checked files as they are on disk, and a partly staged file is marked. Diverged branches ask for rebase or merge each time. Tested with temporary repositories and a local bare remote on Git 2.54.0, macOS; sign-in failures are recognized from Git's messages and have not been tried against a real host. [git commit](https://git-scm.com/docs/git-commit) · [git switch](https://git-scm.com/docs/git-switch) · [git restore](https://git-scm.com/docs/git-restore)

## File mentions (December 17, 2026)

The composer is UI SDK's `TokenInput` in place of a textarea, so a mentioned file can be a chip within the text. The draft stays a string: the token codec writes each file as a Markdown link, `[name](path)`, which every agent reads as it stands and which needs no new contract field. Only a link whose text is exactly the file's name counts as a mention, so other links and `@types/node` stay text. The agent is given the path, not the file's contents. The design follows T3 Code's chip and drawer, in gray.

## Find in thread (December 17, 2026)

The browser's own search cannot see turns that a long thread has not mounted, so the search reads the turns' stored text and the list mounts the chosen turn. Matches on screen are painted with the CSS Custom Highlight API, which leaves the rendered Markdown untouched. The stored Markdown is only roughly what is rendered, so in a message where the two differ (math or a diagram, for instance) the count can be higher than what is marked, and the last mark stands in.

## Pages in replies (December 17, 2026)

A visual in a reply is a tool call, not a format one agent's own app understands, so it works the same for every provider: `show_html` is served to Codex, Claude Code, Cursor and Grok Build over Yokai's loopback MCP server and given to local models directly. The HTML is stored with the turn and left out of what the window is sent until the page is shown. It runs in a sandboxed frame with no network; loading libraries from a CDN, and Codex's own `visualize` directive, are not supported.

## One briefing for every agent (December 17, 2026)

What an agent must know to write for Yokai is one text (`yokai-context.ts`), so no provider is a special case, and each adapter sends it by the best channel its agent has. It names a tool only when that agent was given it. Codex's developer instructions for the thread take the place of a `developer_instructions` set in the person's Codex config. ACP has no instruction field, so Cursor and Grok Build get it once, ahead of the first prompt, and a long session that compacts its history may lose it.

## Local models turned off (December 23, 2026)

At the project owner's request, Ollama and LM Studio are hidden until there is time to work on them. One list, `offeredNativeAgents`, is empty: no native provider is created, and Settings, the Model picker, reviews and title requests leave them out. The provider names stay in the contract so saved threads, settings and preferences still load. The Electron tests that need a local model are skipped while the list is empty; the adapter unit tests still run.

## Generated color themes (December 23, 2026)

At the project owner's request, color themes work like Linear's: three values make a theme, in place of palettes written by hand. The generator is TypeScript, not CSS relative colors, because CSS cannot promise a contrast ratio and the terminal, diagrams and window background cannot read the result. It is in the contract package because the main process and the renderer both need it, and it adds no dependency. A `palette` saved by an earlier version becomes the matching pair of themes. Themes from extensions, a separate sidebar theme and the window layout in the same mock were left out.

## The Yokai service (December 23, 2026)

At the project owner's request the backend moved out of Electron main into a process of its own, so that a phone, a browser or a Mac without a screen can use the same backend later. Serving those clients from Electron main would still need the desktop app, and a hidden desktop app would keep Electron on a server.

- **One runtime.** The service and extensions run on Electron's own Node through `child_process.fork` and `ELECTRON_RUN_AS_NODE`. `utilityProcess` was dropped because only Electron main can start one. This depends on the [`runAsNode` fuse](https://www.electronjs.org/docs/latest/tutorial/fuses), which packaging must leave on.
- **Which binary.** `fork` in Electron main starts Electron Helper. To the Keychain that is another program, and with throwaway entries macOS asked before it could read what main had saved. With `execPath: process.execPath` the service read and rewrote the entry without a prompt and showed no Dock icon. The alternative, passing secrets through main, would send them over the channel and leave a service without a desktop with nobody to ask. Extensions stay on the helper, so they do not gain that access. Main passes its path, `process.helperExecPath`, which Electron 45.6.1 sets in main but leaves out of its types.
- **Lock.** An open transaction on a small SQLite file, because the system releases it after a crash and it needs no dependency.
- **Restart.** A crash is followed by a restart unless the last one was under 60 seconds ago, so a service that cannot run does not loop. The 30-second start limit leaves room for the 10-second wait for the lock.
- **Discard.** The file goes to the Trash before `git rm --cached` runs. The other order could leave a file in neither place if Yokai quit in between.

macOS only for now.

## The phone feels like a phone app (December 24, 2026)

The owner asked for a native feel and chose the `phone-rooms` mock over a tab bar and two other layouts. The phone still runs the desktop's components, so nothing is built twice: larger tokens, a scroll-snap strip for the three rooms and the UI SDK's own sheets do most of it. A phone can add it to its Home Screen. This was first left out on the guess that the self-signed certificate and separate cookies would break pairing. In the iOS 26 simulator the installed app opened paired, and one of three installs showed the certificate warning once inside the app. There is no service worker, so nothing works offline: iOS does not need one to install, and browsers do not register one over an untrusted certificate. Not tried on a real iPhone or on Android.

## The phone runs the desktop app (December 24, 2026)

The owner wants every desktop feature on a phone, looking like the desktop. A separate phone UI was chosen first and dropped, since it would build each feature twice. The Mac serves the same renderer, a second bridge replaces the preload, and narrow screens get a few layout rules. A paired device is trusted as the owner: it may trust folders and answer approvals, but never approve another device. Events are server-sent rather than WebSockets, which iPhone Safari is reported to refuse for a self-signed certificate.

## Pairing on the local network only (December 23, 2026)

At the project owner's request, devices connect over the local network and nothing else. Tailscale was designed first and removed. The connection is HTTPS with a self-signed certificate, which costs a browser warning once, rather than plain HTTP, which would let anyone on the network read the token. The certificate is made with the system's OpenSSL, and `uqr` 0.1.3 (MIT, no dependencies) draws the QR code. The control socket is opened only by the headless service, because a socket in the desktop app would let any local program approve a device without a window.

The first real phone could not connect: a managed work Mac did not resolve its own `.local` name. Yokai now falls back to the network address in that case. The name stays first because an address changes with the network.

## Threads with no project

On December 24, 2026, at the project owner's request, **No project** stopped asking for a folder: each such thread gets a new one under `~/.yokai/threads`, outside the profile like worktrees. One folder per thread was chosen over a shared scratch folder or the home folder, so threads cannot overwrite each other's files and an agent does not start with all of the person's files. A thread whose folder has gone still asks where to go on. Work in an existing folder is done through a project.

## Extension sandbox (December 26, 2026)

Removed with extensions on December 29.

Extensions that name no `programs` run under a macOS Seatbelt profile. Node's [permission model](https://nodejs.org/api/permissions.html) was not used: its documentation says it does not protect against malicious code. Extensions that name programs stay unconfined, because `git` and `glab` need the person's files, accounts and network, and a profile wide enough for them would promise more than it holds. Checked on macOS 27 with Electron 45.6.1's helper and Node 26.15.1. Linux has no sandbox yet.

## Project folders and worktrees (December 27, 2026)

A started thread keeps the folders it started with. Following the project instead would move an agent's working directory and permissions in the middle of a conversation, and agent sessions cannot be resumed with other folders. Removing a project is still the way to take folders away from its threads.

A worktree copies every repository, not only the first folder's, because copying one left the others edited in place by a thread that looked separate. Branches are named from the first message by a fixed word filter rather than by a model, so a name costs nothing, is known before the agent starts and sends the message nowhere new.

## Finishing a worktree (December 28, 2026)

A merge brings the base into the worktree first and then only fast-forwards the base. Merging in the project's folder instead would leave conflict markers in files the person may be working on, and a failed merge there would need undoing. The cost is a merge commit from the base when both have moved, unless the work is squashed.

Removing a worktree keeps its thread. The conversation is worth reading after the work is merged, and tying the two together meant deleting one to clean up the other. A restored checkout goes back to the same path, since agents find a session by its folder.

A thread with a worktree always asks before it is deleted, even with that question turned off in Settings, because ignored files such as `.env` have no other copy.

## Context breakdown and plan limits (December 28, 2026)

Both come from the agents and neither is estimated. Checked against Claude Agent SDK 0.3.346 with Claude Code 2.1.358, and codex-cli 0.180.0.

- **Claude context.** `getContextUsage({ detail: 'summary' })` answers from the last response without asking a model. Its rows are matched by `id` and `kind`, never by name. Unknown rows, and what the rows leave out of the total, are **Other**; rows that pass the total are not drawn.
- **Claude limits.** The SDK's only full reading is `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET`, called with `skipBehaviors` so it does not scan saved sessions. Its answer is validated, and a failure is ignored. The supported `rate_limit_event` in replies covers for it, one window at a time and sometimes without a percentage. The call counts from 0 to 100 with ISO times; the event counts from 0 to 1 with seconds.
- **Codex.** `account/rateLimits/read` when a thread connects, then `account/rateLimits/updated`, which is sparse: a null keeps the earlier value. Only the plan's own allowance (`codex`) is read, and windows are told apart by length. Codex does not say what fills its context, so Yokai shows how its last request was counted.

A limit is one reading for each agent on a Mac, not one for each thread, since threads share the account. It is not saved: a reading from yesterday would be wrong more often than useful. A paired Mac sends its own. The new fields are part of the strict contract between Macs, so a Mac on an older Yokai cannot read one that sends them until both are updated.

## Browser (December 28, 2026)

Pages are `WebContentsView`s, not `<webview>` or frames. Electron advises against `<webview>`, and many sites refuse to be framed. The cost is that a view is always above the workbench, so a picture stands in when a menu has to be over it. Checked on Electron 45.6.1: `capturePage()` and input through the DevTools protocol work on hidden and covered views, while the protocol's own `Page.captureScreenshot` does not return for a hidden one.

Agents get Yokai's own tools instead of a separate browser MCP server, so the person and the agent share one page and one question about each site covers every agent. They read a page as text with a ref for each element, and take a picture only when looks matter.

Codex 0.180.0 asks through `mcpServer/elicitation/request` before a tool that is not read-only. Yokai accepts that for its own server only, which never elicits anything itself, and sets `tool_timeout_sec` so a question can wait for the person. This was read from the generated schema and not yet tried with a signed-in Codex.

A window opened by a page becomes a tab and the opener gets nothing back, so sign-ins that report through a popup may not finish. A tool call of the kind `browse` and an approval of the kind `site` are new in the contract between Macs, so an older Yokai cannot read a thread that has them until it is updated.

## Browser for local development (December 30, 2026)

- **Only this computer's own links open beside the chat.** A website's link still goes to the default browser, where the person is signed in.
- **Saved tabs load when shown,** not at start, so opening Yokai does not send a request to every site. Electron main keeps them, as it owns the pages and the service holds none of it.
- **The terminal finds addresses itself** through xterm's link provider rather than its web links addon, which would make every website in the output clickable.
- **Requests come from `webRequest`,** not the DevTools protocol, which would have to be attached to a page before an agent uses it. The cost is no bodies.

## A managed dev server (December 30, 2026)

The owner asked for what makes the browser useful for building any web app, and chose this first. A server started in a terminal tab was unknown to the rest of Yokai: the browser could not start it, a worktree's took the same port, and no agent could see why a page failed.

- **One command for each project.** A command that starts several servers covers most projects. Several named services would need a list, a port for each and a choice of page.
- **One server for each folder,** not for each thread. Threads in Local edit the same files, and a second server would fight over the port.
- **`$PORT` only in worktrees.** Local keeps the port that sign-in callbacks and bookmarks already use.
- **The address is read from the output,** as no convention says where a server listens. One that prints none has no page to open.
- **In the browser's row, set up in a dialog.** The mock first had it in the thread's header and in Settings; the owner moved both next to the page they are about.
- **Agents may read the output and start the saved command.** Reading saves them starting a second server to see an error. The command itself stays the person's.
- **No restart after a crash.** It would hide the error and could loop.

## Agents answer from the documentation (December 28, 2026)

`docs/` is split by reader into `user/`, `internals/` and `operations/`, and agents search it with one built-in tool, `yokai_docs`. A tool, rather than text in the briefing, costs a thread nothing until someone asks about Yokai. It reads the files in the checkout, so an answer matches the version that is running and needs no network. Search is SQLite's own full-text index, which `node:sqlite` already provides; embeddings would add a model and a download for a few dozen pages. One tool with two optional inputs, rather than separate search and read tools, keeps the list every agent carries short. Grok Build and Cursor decide for themselves whether to ask before it runs, as for `show_html`.

## Project environments (December 28, 2026)

A worktree starts without ignored files and dependencies, so each one had to be readied by hand. Codex, Cursor and Conductor solve this with a setup script, and Yokai follows them.

- **Files, not variables.** Yokai copies files such as `.env` instead of storing values, so it keeps no secrets of its own.
- **In the app profile, not the repository.** A script that came with a repository would run code from whoever wrote it. The cost is that a team cannot share one yet.
- **The agent waits.** It would otherwise start in a folder without its dependencies. The wait can be cancelled, and a failure removes the worktree, since nobody has worked in it.
- **Actions run in a terminal**, where they can be watched, answered and stopped.

The database gained a nullable column without a new version, as an earlier Yokai names the columns it reads and still opens the file. Projects are not sent between Macs, so the stricter contract there is unaffected.

## One wording for every agent's tool calls (December 29, 2026)

Rows used each agent's titles, so a search was *Grep x*, *Search for 'x'* or *used 1 tool* depending on who ran it. Adapters now report what a call did as data and the window words it once. Rewriting titles in each adapter would have kept grouping and icons dependent on matching text.

Calls are grouped by purpose rather than by kind, because agents alternate reads and searches and so rarely make three of one kind in a row. Looking around folds from two calls, as single reads matter least; a change or a command keeps its own row until there are three.

A command's result is its last line, not parsed test counts, which would need a rule for every tool. Grok Build's own titles and arguments were taken from the ACP kinds and the test fixtures, not from a signed-in run.

`about` and `result` are new in the strict contract between Macs, so an older Yokai cannot read a thread that has them until it is updated.

## Git providers built in, extensions removed (December 29, 2026)

At the project owner's request, GitHub and GitLab became part of the service and the extension system was deleted: the SDK, manifests, worker processes, sandbox, trust store, credential broker and test fixtures. GitLab had been its only user since third-party tools moved to MCP, and it ran outside the sandbox anyway because it starts `git` and `glab`. What it needed from the platform cost more than the feature.

- **One interface.** `GitProvider` holds what the hosts share, and screens ask it for names and abilities. The tab, its blocks, the cache and the review flow came over from the GitLab extension.
- **`gh` and `glab`, not tokens.** Both hold the person's sign-in, single sign-on included. A sign-in of Yokai's own would need a registered app for each host and a secret to keep. The cost is a tool to install.
- **No switch in Settings.** The tab does nothing until it is opened, so the old consent question had nothing left to ask. Folder trust is asked before a fetch or push instead, as for other Git actions.
- **GraphQL for GitHub reads.** REST has no review decision and no resolved state of code threads, and would take a call for each request's checks. Fields and enums were checked against GitHub's [public schema](https://docs.github.com/en/graphql/overview/public-schema) and `gh` 2.95.0. Conflicts are read for one request only, as computing them for a list is slow.
- **Approving on GitHub** reads the newest commit first, because [the endpoint](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request) accepts an older one. A commit pushed between the two calls is not covered by the approval, which names the one shown.
- **Old data.** `trusted-extensions.json` and extension tokens in the Keychain are no longer read and are left in place. A thread's saved GitLab tab opens as Pull requests.

Only fake tools were used in tests; no signed-in account was used to check this.

## Undoing a turn from copies, not from the agents (December 29, 2026)

An agent's edits could be undone only through Git, which mixes them with the person's own. Yokai now copies a thread's files around each turn. Mock: `docs/mocks/undo-turn.html`, design A.

- **Copies, not reported diffs.** Agents report what their edit tools did, and leave out what a command changed. Applying their diffs backwards would miss a lockfile and fail wherever a line had moved.
- **A store of Yokai's own.** Stashes, hidden refs or a second index in the person's repository would show in their tools, keep objects there and do nothing for a folder without Git. Its objects are not borrowed either, since cleaning up that repository could remove them.
- **Git as the format.** It already stores each version once, skips unchanged files quickly and compares trees. `core.fsync` is off, because a copy lost in a power cut costs one undo and waiting for the disk would slow every turn.
- **Going back to a point.** Undoing a middle turn alone would leave later edits on lines that no longer exist. One undo at a time keeps Redo's meaning plain.
- **The person's edits win.** A file changed since starts unticked, and one that changes while the dialog is open is refused rather than overwritten.
- **The agent waits for the copy,** at most 10 seconds. A copy made while it works would already hold its changes.

Edits the person makes during a turn cannot be told from a command's and count as the turn's. A turn whose only changes came from commands has no card, and so no button of its own.

`snapshot` and `undone` are new in the strict contract between Macs, so an older Yokai cannot read a thread that has them until it is updated.

## A plan is not an approval (December 29, 2026)

At the project owner's request the composer was redrawn. Mock: `docs/mocks/composer-stop.html`, design B1.

- **A plan leaves the approval card.** It asks what to do next, not for permission, so it opens above the message. Writing says what to change, which **Keep planning** could not.
- **A request takes focus.** It used to wait in the conversation, so that typing could not answer it. A pause of 600 ms without a key gives the same safety and lets the keys work at once after it. Focus is never taken from a terminal or a file.

`note` is new in the strict contract between Macs, so a paired Mac with an older Yokai refuses **Revise**; **Start** still works.

## Packaged with Electron's own packager (December 29, 2026)

Yokai ran only from its source folder. `pnpm package` now makes an app and a disk image.

- **`@electron/packager`, not electron-builder or Forge.** It makes the bundle and can sign and notarize it later. The disk image is one `hdiutil` call. Its updater came [later](#yokai-updates-itself-december-30-2026).
- **Packages from `pnpm deploy`,** as plain folders. pnpm's own layout is links into the checkout, which a bundle cannot hold.
- **The source layout is kept,** so there is one set of paths. Only the docs lookup and the `yokai` command tell the two apart.
- **Same profile as from source.** Threads carry over. The two cannot run together, which the profile lock already ensures.
- **Signing is asked for** with `--sign` or `--notarize`, as it uses the owner's certificate and sends the app to Apple. The signing tool's default entitlements include the camera, microphone, location and photos; Yokai has its own list of two.

## One branch, and releases from tags (December 29, 2026)

At the project owner's request, every pull request goes to `main` and [a version tag](../operations/releasing.md) makes a release. For one day before, features met on a second branch, `beta` and then `dev`, that was merged into `main` to release. With one person working, it added a pull request and a test run for each change and gave nothing back.

- **The tag is the version.** Raising it in the code would need a commit after the tag, by a bot allowed to push to `main`, and the tagged code would still hold the old one. The build writes the tag's version into the app.
- **A draft, not a release.** Publishing cannot be taken back once people have downloaded it, so a person takes that step.
- **The app is built only for a release.** At the owner's request there are no nightly builds. A packaging fault therefore shows only at a release, unless `pnpm package` is run first.
- **The checks run again for a release.** Two pull requests can each pass and break together on `main`.
- **An API key for Apple,** not an Apple ID and password. It can be revoked by itself.
- **The secrets are in the `release` environment,** which only version tags can use, and only an administrator can make those. As repository secrets, any branch could read them with a changed workflow.
- **No Electron tests yet.** They need a desktop session and have not been tried on GitHub's Macs. A test that fails there now and then would block every merge.

## A download page of its own (December 29, 2026)

At the project owner's request, `apps/site` is a static [download page](../operations/site.md). Mock: `docs/mocks/marketing-site.html`, design A.

- **Prerendered React,** so it uses the app's own button and colors, and still reads and downloads without a script.
- **The version is read when it is built,** not in the visitor's browser. The page then sends nothing about a visitor to GitHub and cannot fail on its limits. The cost is building it again after each release.
- **On the owner's Dokploy server,** from a Dockerfile, so its build does not depend on what Dokploy guesses about a workspace. A workflow asks for a new build when a release is published, not when it is tagged, as a tag only makes a draft.
- **Outside `pnpm build`.** Packaging the app must not wait for, or fail on, a website.

## Terminal output in messages (December 30, 2026)

The owner chose tools for asking about an error over agent control of the terminal.

- **Agents get no access.** Reading and typing were designed and turned down. An agent sees what the person sends.
- **Buttons fill the message box and never send**, so the output can be read and cut first, and words added.
- **A shell hook tells when a command fails.** Guessing from the words in the output is wrong too often. The sequence is Yokai's own, OSC 6973, not iTerm's 133 or VS Code's 633, so that a person's integration for those is neither read nor broken.
- **bash 3.2, which macOS ships, is left out.** It has no `PS0`, and a `DEBUG` trap would take the place of the person's.
- **What is sent is saved**, unlike other attachments: without it, a thread opened later has the question and not the error.
- **`@xterm/addon-search` 0.16.0**, released with xterm.js 6.0.0, finds text. It sets the color of a match inline, which the content security policy blocks, so a class in `style.css` does it.

## Yokai updates itself (December 30, 2026)

At the project owner's request, Yokai finds and installs its own updates. Mock: `docs/mocks/app-updates.html`, design B, chosen over a sidebar row and a dot on Settings.

- **Electron's own `autoUpdater`, with no package added.** It replaces the app only with one signed by the same developer. electron-updater and update.electronjs.org were not needed for one platform and one public repository.
- **Yokai downloads, Squirrel installs.** `autoUpdater` downloads as soon as it finds an update and reports no progress. Giving it a `file://` feed leaves asking, progress, cancelling and the checksum to Yokai.
- **A ZIP beside the disk image,** in each release, as Squirrel opens nothing else.
- **In main, not the service,** as only Electron can install, and a paired device must not restart the Mac's app.
- **Quitting also installs.** Squirrel does so once it has the update, and Yokai says it. Nothing reaches Squirrel before the person chooses **Update**.
- **Verified on Electron 45.6.1** with a packaged 0.1.1 that updated to 0.2.0 and opened again. Both were signed for the test only and the release was made up. An update between two notarized releases from GitHub has not been tried.

## Agents read other threads (January 2, 2027)

At the project owner's request, an agent can list, search and read the other threads of its project.

- **No question.** A question for each thread, at every access level, was built first. The owner then chose to always allow it within a project. The cost is that a provider can receive what was written for another without the person being told beforehand; the reply shows each call.
- **Only the project, and never the thread itself.** Reading itself would go around the choice of **Include it** after a change of agent.
- **What a handoff has, and no more.** Commands and their output are long, and hold secrets more often than replies do.
- **No writing.** Agents that start or message threads by themselves could set each other off. Suggesting a thread, for the person to start, is designed in `packages/ui/mocks/thread-tools` and not built.

## Dependencies brought up to date (January 2, 2027)

Every package is at its newest version except two, each held back on purpose.

- **TypeScript stays on 6.0.** typescript-eslint 8.79.0 supports versions below 6.1, and TypeScript 7 no longer has the API it is built on. Move when typescript-eslint supports it.
- **`@types/node` stays on 24,** the Node that Electron bundles and that CI and the site's image run. Newer types would accept calls that fail there.
- **pnpm 12.31.0,** as 12.9.1 had a critical advisory (fixed in 12.10.0). An older pnpm that skips install scripts downloads it but cannot run it, so install that version itself.
- **The MCP SDK stays on its v1 package.** Version 2 is split into new packages and is a migration of its own.
