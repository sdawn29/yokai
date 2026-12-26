# Yokai

A desktop-first, extension-first AI agent harness. Yokai includes a desktop workbench, a local extension runtime, mock sessions, Codex through App Server, Claude Code through the Claude Agent SDK, and Grok Build and Cursor over ACP. The Hello Yokai extension adds a command, a view and an echo tool.

## Run locally

Use Node.js 24.14.1 or newer and pnpm 12.9.1.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Electron downloads its platform binary on first launch. You can fetch it ahead of time with `pnpm --filter @yokai/desktop exec install-electron`. The GUI needs a desktop session.

The desktop shell serves the React and Vite bundle. Home is the session workspace with collapsible sidebars and a right pane with Changes, Files and a Terminal. Sample content appears only in the web preview.

### Configure Yokai in Settings

- **Layout** changes sidebar visibility and resets divider widths. Layout changes apply immediately and survive restart.
- **Providers** lists every agent with its status. For an agent, **Install** runs the vendor's official script after a confirmation, and **Sign in** opens its browser sign-in. Yokai tells you about newer versions and updates only when you ask.
- Each agent shows its executable. Choose a trusted local executable or restore the default path. Changes apply immediately to new connections. Responses already in progress can finish.
- Local models are [turned off for now](#local-models). When they are on, Ollama and LM Studio show their server check, model identifier and loopback port, with a download page for each. Start the provider's local server separately. Turning a provider off keeps its saved model and port. The default Ollama port is 11434 and the default LM Studio port is 1234.

Local model and port changes apply when saved and persist across launches. Launch environment variables take precedence over saved values. Settings marks fields controlled by the environment.

### Use projects

In **Home**, choose **Add project**, enter a project name and use **Add folders** to select one or more local source folders. You can use the picker again to add folders from different locations. Choose **Create project** to save it. Open the project from the sidebar and choose **New thread**, or pick a project directly in the new thread composer. External agents use the first source folder as their working directory. Grok Build gets the other folders with `--add-dir` and is told about them. Codex uses runtime workspace roots. Claude Code receives them as additional directories.

Project names, source folders, and agent threads are remembered across launches. The project page adds and removes folders and sets which comes first; threads already started keep theirs. **Remove project** forgets the registration and moves its threads to **No project**. Project files stay on disk.

Between turns, open **Model** in the conversation and choose a model from another available agent's tab. The transcript and draft stay in place. The new agent begins a fresh session when you send your next message.

Yokai reopens the thread you had open last. When that or another saved external-agent thread opens, you can start drafting while the provider reconnects. Send becomes available when the connection is ready. If reconnecting fails, choose **Continue from transcript** to keep using the same thread. A thread with no saved session does this on its next message without asking. Your next message includes recent saved prompts and replies as context for a fresh session with the same provider. You can also choose **Retry connection** if Yokai tried to reconnect.

Yokai summarizes older Ollama and LM Studio messages as their context grows. When an external agent reports a context-window error that Yokai recognizes, your next message asks that provider to summarize older messages, then starts a fresh provider session with the summary and recent turns. The full saved transcript stays in the thread.

To delete a thread, open it, choose **Delete thread** from the **•••** menu in the header and confirm. This permanently removes its saved messages from the workbench database and leaves project files alone. It does not remove the agent provider's own session history, or the `threads.json` backup from an earlier version. Stop a running response first.

Yokai stores projects and agent threads in `workbench/workbench.sqlite` under the Electron profile. There is no fixed limit on threads or turns. Yokai keeps the eight most recently used agent sessions connected; an older thread reconnects when you open it, and permissions you allowed for that agent session are asked again. A thread in Plan or Q&A mode, with a background task, or without a session to resume stays connected. Search matches saved titles, prompts, and replies. On first launch with SQLite, Yokai imports the existing `projects.json` and `threads.json` files and leaves them in place as backups. App settings stay in `workbench/settings.json`.

### Trust a folder

The first time an agent is about to run in a folder, Yokai asks whether to trust it. One answer covers Claude Code, Codex, Grok Build and Cursor, and Yokai remembers it. Trusting lets the folder's own agent settings, hooks and MCP servers run with your user account, so trust only folders whose contents you trust. **Cancel** starts nothing. Until you trust a project, the model and command lists don't include what the project itself adds.

There is no control to withdraw trust yet. Quit Yokai and delete the folder from `trusted-folders.json` in `~/Library/Application Support/Yokai/`. Grok Build and Cursor also keep their own records, so remove it there too.

### Use slash commands

Type `/` at the start of a message to list commands, keep typing to narrow them and press **Enter** to choose. **Escape** closes the list.

- **Skills** are `SKILL.md` files in `.agents/skills/<skill-name>/` inside a project source folder. Choosing one puts its text in your message so you can edit it before sending. Yokai reads UTF-8 files up to 16 KiB, and the whole message can hold 8,192 characters.
- **Agent commands** are the ones your agent offers. They follow the selected agent, including before a thread starts, when the first `/` can take a few seconds while the agent starts. They are sent to the agent as your message.
- **Thread** commands start a thread, open the model or project picker, or delete the thread.
- **Extensions** commands come from enabled extensions and run at once.

### Try a mock agent session

In **Home**, choose **New thread** and select **Mock agent** in the composer's **Model** menu. Type a message and send it to stream a deterministic reply. **Stop response** cancels the active turn. Select **Request approval** in the **Scenario** menu and send another prompt to try **Allow once** or **Deny**. Select **Simulate failure** to test recovery, then switch back to **Reply** and send a new message. You can switch threads during a run.

Reopen a saved mock thread from the sidebar to continue it. Yokai keeps partial replies from interrupted turns and expires pending approvals. The mock agent uses local timers and simulated actions, with no credentials or provider setup.

### Connect Grok Build

Grok Build is xAI's [`grok` command](https://docs.grok.com/build/cli/reference). Cursor's own CLI, which the same company now calls the legacy CLI, is a separate provider below. Threads that an earlier Yokai moved from Cursor to Grok Build stay with Grok Build.

1. Install with `curl -fsSL https://x.ai/cli/install.sh | bash`, then sign in with `grok login`.
2. Run `pnpm build && pnpm start`. Yokai checks `~/.grok/bin/grok` on launch. If your CLI lives elsewhere, select it under **Settings → Grok Build** or use an absolute launch override, for example `YOKAI_GROK=/path/to/grok pnpm start`.
3. In **Home**, choose **New thread**, pick a model from the composer's **Model** menu and send a text prompt. If you selected **No project**, the agent works in a new folder Yokai makes under `~/.yokai/threads`, which is removed with the thread only if it is still empty. Use **Stop response** to cancel. When Grok Build supplies a reviewable action and one-time approval options, Yokai shows the operation details with **Deny** and **Allow once**.

Yokai shows the last successful model list from the local cache and refreshes it in the background. Effort can be chosen before the first message, for models that offer it. Grok Build takes images and text files.

Choose what Grok may do without asking with **Access**, and turn on **Plan mode** from the composer's **+** menu. Yokai names the permission mode for every session, so an always-approve setting in your Grok configuration does not apply to Yokai threads, and `/always-approve` and `/auto-review` are not offered. Questions and plans arrive as cards. While a reply runs you can steer it, and finished replies offer **Fork conversation**. Subagents and background commands appear under **Agent activity**. **Changed files** shows the edits Grok made through its edit tools, not changes made by shell commands.

Grok Build uses its own account, configured tools and allow rules. After restarting Yokai, reopen a saved thread to resume it when the CLI still has the original session. The browser preview uses sample sessions.

This adapter follows the [published Grok Build source](https://github.com/xai-org/grok-build) and is tested against a fake CLI. It was also checked against a signed-in `grok` 1.0.112; [the decision record](docs/DECISIONS.md#grok-build-feature-parity) says which parts.

### Connect Cursor

1. Install with `curl https://cursor.com/install -fsS | bash`, then sign in with `cursor-agent login`. The installer also adds an `agent` command, which can replace one of the same name from another tool.
2. Run `pnpm build && pnpm start`. Yokai checks `~/.local/bin/cursor-agent`. Select another copy under **Settings → Cursor** or set `YOKAI_CURSOR_AGENT=/path/to/cursor-agent`.
3. Choose a Cursor model from the composer's **Model** menu and send a prompt.

Cursor's own settings decide what it asks about. By default it can read and edit project files without asking at any access level, and runs without asking whatever your Cursor configuration already allows, so **Ask** covers only the requests Cursor sends. **Auto** is not available. Plans arrive as cards, and Cursor's checklist shows under the reply. Approving a plan leaves Plan mode; send a message to have it carried out. **Q&A mode**, in the composer's **+** menu, is Cursor's read-only mode: it answers without editing files or running commands, and replaces Plan mode while on. Subagents appear under **Agent activity**, without a Stop button of their own. **Changed files** covers Cursor's edit tools, not changes made by shell commands. A picture Cursor generates shows under the reply; generating one uses your Cursor account. Cursor may ask its questions in the reply text. Cursor cannot be steered during a reply and its replies cannot be forked. The model you pick also becomes the Cursor CLI's own default. Cursor no longer publishes documentation for this interface; see [the decision log](docs/DECISIONS.md#cursor-over-acp) for what was and was not verified.

### Connect Codex App Server

1. Choose **Install** and then **Sign in** under **Settings → Providers → Codex**, or run `curl -fsSL https://chatgpt.com/codex/install.sh | sh` and `codex login`. [Codex authentication](https://developers.openai.com/codex/auth)
2. Build and launch with `pnpm build && pnpm start`. Yokai starts `~/.local/bin/codex app-server` over stdio. For another CLI location, select the `codex` executable under **Settings → Codex** or use `YOKAI_CODEX="$(command -v codex)" pnpm start`.
3. In **Home**, open **New thread** and select **Codex** in the **Model** picker. Yokai selects the default from the visible model list and offers each model’s supported reasoning efforts. Context length is managed by Codex.

Choose what Codex may do without asking with [**Access**](#access-levels). A thread starts at **Ask**. Codex permission profiles are not offered.

Turn on **Plan mode** from the composer's **+** menu to have Codex explore a task with read-only sandbox settings. Answer any questions and review the proposed plan. **Request changes** focuses the composer for another planning turn. **Implement plan** starts a regular turn at the thread's access level. Your draft and attachments stay in the composer. Turn **Plan** off to send a regular message yourself. The toggle appears when Codex advertises both planning and default modes.

While Codex is working, type a follow-up and press **Enter**. Confirmed instructions appear in the same turn. Steering takes text only. If the turn has finished, your draft stays in the composer.

Expand a file under a Codex reply to review the net changes for that turn in **Unified** or **Split** view. The **Changes** tab shows the latest turn as Codex reports updates. Use **Uncommitted** for a separate review of the working tree, and commit, push, switch branch, undo or open a pull request from the same tab. See [Git](docs/GIT.md).

To explore a different direction, wait for Codex to finish and choose **Fork conversation** beside **Copy reply**. The new thread includes the selected reply and everything before it. It opens at **Ask** with an empty composer. Later messages and your draft stay in the original. Both threads use the same working files. Resume an older thread first. Forking is available only for replies Yokai can match to Codex history.

When Codex delegates work or leaves a command running, choose **Open** on the composer's status line, or **Subagents** in the right sidebar. Open a subagent to see its assignment, latest progress and reply. Open a background task to see recent command output. **Stop** beside a command targets that command alone. A command can continue after Codex finishes replying.

Upgrading from ACP? Yokai ignores saved paths named `codex-acp` and the old `YOKAI_CODEX_ACP` override. Check any custom executable path. Local transcripts stay in place. Yokai tries to resume the original provider thread by ID. If Codex no longer recognizes it, use transcript continuation. Yokai leaves authentication to the CLI and does not forward API-key environment variables.

For a standalone draft, Yokai previews the catalog in an empty temporary folder. The model is checked again in the thread's folder when the session starts. If the preview fails, retry or use **Codex default** to resolve the model when connecting.

### Connect Claude Code

1. Choose **Install** and then **Sign in** under **Settings → Providers → Claude Code**, or run `curl -fsSL https://claude.ai/install.sh | bash` and `claude auth login`. Yokai never reads its credentials. [Claude Code setup](https://code.claude.com/docs/en/setup) · [Claude CLI reference](https://code.claude.com/docs/en/cli-reference)
2. Build and launch Yokai with `pnpm build && pnpm start`. Yokai checks `~/.local/bin/claude` on launch. Select another executable under **Settings → Claude Code** or launch with `YOKAI_CLAUDE="$(command -v claude)" pnpm start`.
3. In **Home**, open **New thread** or wait for an open thread to finish its current turn. Open **Model** and choose the **Claude Code** tab. Select a model or **Default** and send a message. With **No project** it works in a folder of its own; use a project to supply your source folders.

Yokai drives your installed `claude` through the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) 0.3.346, so Claude Code keeps its own account, settings, tools and permissions. Yokai forwards no API-key environment variables. After restart, reopen a saved Claude Code thread to resume it when Claude still has the session. Threads saved while Claude Code ran over ACP resume the same way.

### Access levels

Claude Code, Codex and Grok Build offer the same four, from the access control beside the model in the composer, or `/access`. Cursor shows them too, without Auto, and [decides for itself what to ask about](#connect-cursor).

| Level | Edit inside the project | Command, or anything else |
|---|---|---|
| **Ask** | asks | asks |
| **Accept edits** | approved | asks |
| **Auto** | the agent decides | the agent decides |
| **Full access** | approved | approved |

Yokai answers for you at Accept edits and Full access, so the agent needs no special switch. Edits to `.git` and to agent settings folders still ask. Full access also covers files outside the project and network access, including when something the agent read told it to act, so use it only for work you trust. It ends when Yokai quits. An agent's own allow and deny rules still apply at every level, and each agent runs some harmless commands without asking, such as reading a file. Grok Build also runs `mkdir` and `touch` that way, so it can create empty files and folders at **Ask**.

### Use Yokai tools with an external agent

Trust and enable **Hello Yokai** before starting or resuming an external-agent thread. For Codex and ACP agents advertising HTTP MCP support, Yokai supplies its eligible tool catalog for that session. Ask the agent to call **Echo** with specific text. When the agent requests the tool, review the exact arguments in the conversation and choose **Allow once** or **Deny**. Use **Stop response** to cancel a pending call. Start a new thread to include tools from extensions enabled after the original session connected.

### Local models

Ollama and LM Studio are turned off for now and Yokai does not show or contact them. The code, saved settings and saved threads are kept. To work on them, set `offeredNativeAgents` in `packages/workbench-contract/src/agents.ts` to `nativeAgentProvider.options` and rebuild. The next two sections apply only then.

### Use a local Ollama model

1. Install Ollama, start its local server and pull a model. For example, `ollama pull qwen3:4b` installs a model that supports tool calling. If you run the server yourself, `OLLAMA_NO_CLOUD=1 ollama serve` enables local-only operation. [Ollama quickstart](https://docs.ollama.com/quickstart) · [Local-only mode](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)
2. In **Settings → Ollama**, choose **Get model** to fetch `qwen3:4b` if you skipped the pull. Save `qwen3:4b` as the Ollama model and confirm the port. The default endpoint is `127.0.0.1:11434`. The launch overrides are `YOKAI_OLLAMA_MODEL` and `YOKAI_OLLAMA_PORT`.
3. In **Home**, open **New thread**, choose the **Ollama** tab in the **Model** picker and send a message. You can also switch to Ollama between turns. Reopen a saved Ollama thread with the same configured model to continue from recent completed turns.

To try tool calling, trust and enable **Hello Yokai**, then ask the model to use **Echo** with specific text. If the model advertises tool support and requests Echo, Yokai shows the tool and its exact arguments. Choose **Allow once** to run it or **Deny** to continue without it. Tools declared side-effect-free are eligible. Projects organize native threads without sharing folder paths or contents with the model.

### Use a local LM Studio model

1. Load an LLM in LM Studio. In **Developer**, start its local server and keep it bound to loopback. Yokai uses the server without an API token. [LM Studio server setup](https://lmstudio.ai/docs/developer/core/server)
2. Read the loaded model identifier in **Developer**. Save it under **Settings → LM Studio** and confirm the port. The default endpoint is `127.0.0.1:1234`. The launch overrides are `YOKAI_LM_STUDIO_MODEL` and `YOKAI_LM_STUDIO_PORT`.
3. In **Home**, open the **Model** picker and choose the configured model under **LM Studio**. You can configure one Ollama model and one LM Studio model in the same launch. To change providers in an open thread, finish or stop the current turn and choose the other provider in **Model**.

LM Studio chat streams through its Chat Completions endpoint. Yokai checks the LM Studio model catalog before offering tools and enables them when the configured LLM reports that it is trained for tool use. With Hello Yokai enabled, ask the model to run **Echo** and approve the exact arguments in the conversation. Reopen a saved thread with the same provider and model to continue from recent completed turns. [LM Studio tool use](https://lmstudio.ai/docs/developer/openai-compat/tools)

### Try the example extension

1. Open **Extensions**, choose **Add Hello Yokai**, and select **Trust for this session** in the dialog. Or choose **Add folder**, pick the built `extensions` directory (or one extension folder), and **Install** from the **Available** tab.
2. Open the extension and select the **Hello Yokai** view under **Views and commands**. Open **Search** with **Cmd+K** or **Ctrl+K** and run **Say hello**. The greeting count in the view updates.
3. On the extension's **Tools** tab, enter `{"text":"hello"}`, and run **Echo**. The result is `{"echo":"hello"}`. An input such as `{"text":1}` is rejected.
4. Open **Extensions** and choose **Disable**. The command, view and tool disappear. **Enable** makes them available for a fresh activation.

Only add folders you trust to run code as your user. Trust and enabled state last for the current app session. See [Extension development](docs/EXTENSIONS.md) and [Security](docs/SECURITY.md).

### Use extension credentials on macOS

For a trusted extension that declares an authenticated read, open its **Extensions** detail page and choose **Set token**. The native prompt shows the destination. Save a service-issued read-only token, then run the declared command from **Search**. Choose **Remove token** on the extension page to clear the Keychain entry. [Extension credential setup](docs/EXTENSIONS.md#authenticated-reads-on-macos)

### Read a GitHub pull request on macOS

1. Run `pnpm build` and start Yokai. In **Extensions**, use **Add folder** on the built `extensions` directory, then **Install** GitHub.
2. Open **GitHub** in Extensions and choose **Set token**. Use a fine-grained GitHub token with **Pull requests: Read-only** for the repositories you want to inspect. [GitHub token permissions](https://docs.github.com/en/rest/pulls/pulls?apiVersion=2022-11-28#get-a-pull-request)
3. Open **Read GitHub pull request** under **Contributions**. Fill in **Owner**, **Repository**, and **Pull request number**, then choose **Run tool**.

```json
{ "owner": "octocat", "repo": "Hello-World", "number": 1 }
```

The result shows the title and head SHA beside a scrollable unified diff. If GitHub reports that the head or base changed during the read, run the tool again. The diff limit is 60 KiB. Use **Remove token** on the GitHub extension page to clear the local credential.

### Read a Jira Cloud issue on macOS

1. Run `pnpm build` and start Yokai. In **Extensions**, use **Add folder** on the built `extensions` directory, then **Install** Jira.
2. Open **Jira** in Extensions and choose **Set token**. Use a scoped Jira Cloud service-account token that supports bearer authentication, or a Jira OAuth access token with issue read access. The account must be able to browse the project and view the issue. [Service-account tokens](https://support.atlassian.com/user-management/docs/manage-api-tokens-for-service-accounts/) · [Get issue permissions](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-get)
3. Open **Read Jira issue** under **Contributions**. Fill in **Cloud ID** and **Issue key**, then choose **Run tool**. Use the site Cloud ID from Atlassian administration. [Find your Cloud ID](https://support.atlassian.com/jira/kb/retrieve-my-atlassian-sites-cloud-id/)

```json
{ "cloudId": "12345678-1234-1234-1234-123456789abc", "issueKey": "PROJECT-42" }
```

The tool shows Jira’s returned issue key, summary, status, and description. Headings, lists, tables, and code remain readable as plain text. This slice reads requirements from the description field.

### Pair a phone

Turn on **Settings → Devices → Allow paired devices to connect**, choose **Add device**, scan the code with the phone's camera and choose **Allow**. The phone must be on the same network. Its browser warns about the certificate the first time. A paired phone then runs Yokai itself and can do what you can do at the Mac, including running commands, so remove a lost one in **Settings → Devices**. Pairing, extension tokens, agent sign-in and opening files in an editor stay on the Mac.

To pair another Mac, choose **Settings → Devices → Add machine → Over SSH** and give its SSH address: Yokai copies this checkout there, builds it, starts it in the background and pairs. That Mac needs Remote Login, SSH key sign-in from this one, Node.js 24.14.1 or newer, pnpm and someone logged in. Or set it up by hand: run `pnpm yokai pair` there and paste the link it prints for a Mac into **Settings → Devices → Add machine** here. Then choose it from **Run in** under a new thread's box; Yokai offers to clone the project there if it is missing. **Continue on** in a thread's menu moves it, with its uncommitted files, between the two Macs.

### Run without the desktop app (macOS)

After `pnpm install && pnpm build`, quit the desktop app and run:

```bash
pnpm yokai install
```

```bash
pnpm yokai pair
```

`pnpm yokai status`, `devices`, `devices remove <n>`, `remote off` and `uninstall` manage it. With no screen on the Mac, sign agents in from a thread's Terminal tab (for example `claude auth login`) and save an extension's token with `pnpm yokai token <extension>`. Neither has been tried on a headless Mac yet, and the background service may not be able to read an agent's saved sign-in. It runs while you are logged in and keeps the Mac from sleeping. It uses the same data as the desktop app, so only one of them runs at a time. Run `install` again after moving the folder or changing your `PATH`.

## Frontend development

```sh
pnpm dev:web
pnpm storybook
```

Vite serves the browser preview with read-only fixture data. Storybook documents the controls and shared grayscale theme. See the [web package guide](apps/web/README.md) and [UI package guide](packages/ui/README.md).

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm test:desktop
pnpm build-storybook
pnpm test:storybook
```

`pnpm test` builds the application and runs the core and IPC suite using real Node child processes for the worker integration tests. `pnpm test:desktop` launches the built Electron app and uses a temporary profile. The test answers Yokai's confirmations and exercises the actual renderer, preload, main process, service and extension worker.

The Electron smoke tests require a desktop session. External agent tests use local fake ACP and Codex App Server processes. The native model tests use fake Ollama and LM Studio endpoints and invoke the real Hello Yokai extension worker. The Storybook interaction and accessibility checks require Google Chrome.

Verified on macOS arm64 with Node.js 24.14.1 and pnpm 12.9.1. The Electron tests live in `apps/desktop/test/desktop`, one file per area, and run one file at a time. The Settings test verifies that the layout, an executable path chosen through the native dialog, and a local model configuration survive restart. On December 9, 2026, a signed-in smoke test with Cursor CLI `2026.10.01-e373342` loaded the model catalog, completed a plain-text ACP turn from a disposable project, and restored the transcript and project membership after restarting Yokai. The workspace remained empty. Automated tests use fake ACP processes for approval, cancellation, disconnect, model selection, and switching agents within a thread. Before the App Server migration, a signed-in Codex ACP 2.13.0 smoke test on the same date loaded eight named models, streamed a reply and restored the project and transcript after restarting. Its disposable workspace stayed empty. Claude Code was verified with a local ACP fixture. A signed-in smoke test with Claude Code ACP 0.116.0 discovered 14 named models and streamed a reply. Claude Code, Codex and Cursor resumed after an Electron restart and recalled a token from the original conversation. Their disposable workspaces stayed empty. Ollama 0.33.3 with the installed `llama3:latest` model streamed a native reply in a disposable Electron profile. A fake tool-capable Ollama endpoint verified approval, denial, cancellation, and continuation with the real Echo extension. LM Studio 0.4.18+1 streamed a live native reply with the existing llama3 model. The fake LM Studio endpoint verified fragmented tool calls, matched tool results, provider switching, and continuation after restart.

See the [architecture](docs/ARCHITECTURE.md), [decision log](docs/DECISIONS.md), and [roadmap](docs/ROADMAP.md) for the current implementation and what comes next.
