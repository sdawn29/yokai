# Security requirements

## Managed MCP servers

Only the host configures [MCP servers](mcp.md). A stdio server is trusted executable code with user permissions and may act during startup or discovery. Tool approval governs requests through the registry. It does not sandbox a program, prevent an upstream from returning sensitive data, or cover an agent's independent connections. The profile must be protected from untrusted writes. OAuth and referenced values live in macOS Keychain. Agents receive the per-session Yokai endpoint.

A server's [MCP App](mcp.md#mcp-apps) is that server's code, drawn in a sandboxed frame. It has no preload bridge and cannot read the workbench. It may load from and send to the domains its server declares, including the arguments and result of its call, and Yokai does not ask about them separately: enabling the server is the trust decision. Only `https` and `wss` domain names are accepted. The app's page starts with a policy naming those domains, under a wider header policy, and the desktop app lets network requests out of that frame alone. The frame cannot move to another server's origin. Those requests are sent as `Yokai/<version>`.

To find local programs, the service runs the person's login shell once, interactively, which runs their shell profile as opening a terminal does. It keeps only `PATH`, which agents, MCP servers, dev servers and Git tools are given, gives up after five seconds and ends what the shell started.

Threats: malicious MCP servers, prompt injection in external content, leaked credentials, unsafe shell commands, unauthorized writes and compromised dependencies.

Electron: contextIsolation enabled, nodeIntegration disabled, sandbox enabled for untrusted rendering, narrow preload API, validate IPC sender and payload, deny unexpected navigation and windows, restrict CSP. No arbitrary remote code in trusted renderer.

Running the backend in a process of its own provides crash isolation, not a security sandbox. Avoid exposing raw secrets. Do not automatically install executable packages or run install scripts from unknown publishers.

Separate connector credential scopes and agent/run policies. Ask for approval before posting reviews, updating tickets, or other external writes. Approval must bind exact operation and arguments, expire and be audited; revalidate target/revision before executing. Avoid duplicate writes with idempotency or reconciliation. External agents enforce their own built-in tool permissions; Yokai cannot guarantee universal control without OS sandboxing.

Treat tool results, PR diffs, issues and documents as untrusted data, not instructions. Avoid secrets in logs and model context. Respect user consent for sending private data to model providers. Scope MCP access per session; avoid unauthenticated network listeners. Use mock credentials and services for tests.

Saved agent prompts, replies, plans, reasoning, tool call titles, file paths, commands and bounded edit diffs are readable text in the Electron profile. Tool input and output, and the subagent and background command log with its tasks and output, are saved too, so avoid putting secrets in command lines or tool arguments. Yokai creates the local workbench database with owner-only permissions on systems that support them. Approval arguments stay in memory. Restoring a transcript never sends a prompt or authorizes an operation. Previously pending approvals expire.

Agent changes are allowed between turns. The service validates the model against the target provider's catalog and rechecks workspace access. A new provider session receives the next prompt and its authorized working directories. Past prompts, replies and approval decisions stay local unless the user includes their text in a new prompt or chooses **Include it**, which sends prompts, replies, proposed plans and attachment names to the new agent's provider with that one message. The window sends only the choice; the service builds the text from its own record.

## Milestone 1 implementation and limits

The workbench uses Electron context isolation, a sandboxed renderer, disabled Node integration and disabled webviews. The preload exposes named workbench operations and strips the Electron event from snapshot notifications. Main checks the owning window and main frame, exact workbench document URL and origin, allowing the navigation fragment, and the service validates payload shape and size before dispatch. A local protocol serves only built assets under a restrictive CSP. Unexpected navigation, windows, requests and browser permissions are denied, except the names of [installed fonts](#preferences-and-app-actions).

The web workbench uses separate desktop and browser-preview clients. Electron assets come from the Vite build. Browser and Files in the preview use local fixture content. The desktop app's web pages are described under [Web pages](#web-pages).

## Processes

The backend runs in the service, a Node process that Electron main starts and talks to over a private channel. The channel is not a network connection. Both ends validate the shape of every message, and the page validates the content of events and results. Main forwards calls only from the workbench page. The service runs with the person's full account rights, like the app itself.

The service decides when to ask the person, and only main reads the answer (see [Confirmations](#confirmations)). An exclusive lock keeps a profile to one service, so two processes never write the same data.

macOS lets a program read the Keychain entries it saved and asks before another program may. The service therefore runs from Yokai's own binary, which saved the tokens. **This is not a security boundary:** any program with the person's account rights could start Yokai's binary itself.

`ELECTRON_RUN_AS_NODE` is removed by the service as it starts, so nothing they run inherits it. Packaging must keep Electron's `runAsNode` fuse on. Anyone who can start programs as the person can then use Yokai's binary as Node.

## Worktrees

Making a worktree runs each copied repository's `post-checkout` hook and filters, so it happens only after the project's folders are trusted. A checkout is covered by the trust given to the folder it was made from, and revoking that covers it too. When its last thread is deleted, Yokai runs `git worktree remove` and `git branch -d` without force: a checkout with changes stays on disk and an unmerged branch is kept. The branch name holds a few words of the first message, so pushing it shows them; runs of more than 24 characters, which may be keys, are left out. Ignored files in a removed checkout are deleted with it, and are named in the question first. A person can also remove a thread's worktree, or merge it, without deleting the thread. Merging writes to the project's own folder: it runs that repository's hooks and filters, so it needs the same trust, and it only fast-forwards. The window sends a session or repository and a message, never a path to delete or a Git argument.

A project's setup script and actions are the person's own commands and run with their account, without a sandbox. The script comes only from the project's settings in the app profile, never from the repository, and runs only after the folders are trusted. A paired device can change it, as it can already use a terminal. Files to copy are paths inside a project folder: the contract refuses absolute paths, `..` and `.git`, and the service refuses a file or a target folder that a link leads outside the repository or the checkout. A copied `.env` can be read by the agent working there. Environments are stored as plain text, so they are no place for secrets.

## Remote access

Remote access is off until turned on in **Settings → Devices** or by `yokai pair`, each after a question. While off, nothing listens.

- A connection from a public address is closed before the TLS handshake, so a forwarded router port does not expose it. A laptop on another private network is reachable from that network.
- The certificate is self-signed. The browser warns the first time, and someone already on the network could pose as the Mac to a person who accepts a new warning.
- On a Mac reached by its address, a change of address makes a new certificate, so the browser warns again and a paired device has to be paired again.
- A request must name the Mac (or loopback) as its host; a claim must also come from the page's own origin, as JSON of at most 4 KB.
- A code is 128 random bits, works once, lasts 5 minutes and is kept in memory. Wrong codes are rate limited.
- A claimed device gets nothing until approved at the Mac, in a dialog Electron main draws or in the terminal that showed the code. No network request can approve. An unapproved device is forgotten after 2 minutes.
- The token is a `__Host-` cookie (Secure, HttpOnly, SameSite=Strict). The service keeps only its SHA-256 hash. A removed device is refused at its next request; a lost phone keeps access until removed.
- **A paired device can do what the person at the Mac can**: run agents and commands, read and change files, use Git and trust folders. A lost or borrowed phone keeps that on the local network until removed.
- An app added to a Home Screen keeps its pairing. Once removed it cannot pair again by itself, as scanning a code opens the browser: it is removed and added again. The web manifest and icons are the only files served without pairing, and they hold nothing about the Mac.
- Only a paired device is served the app's files, `POST /rpc`, `GET /events`, `POST /answer` and `GET /folders`. Posts must come from the page's own origin as JSON. Operations are checked against the same schemas and size limits as the window's.
- Refused from a device: turning remote access on or off, pairing, agent sign-in, opening a file in an editor and opening the Mac's folders. Removing a device is allowed, after a question.
- A question goes to the device that asked and counts as no when it leaves. A device's request never opens a dialog on the Mac, except the macOS notification test.
- A device name is cut to 40 characters and stripped of control characters.
- Codes, tokens and cookies are not logged.
- The headless service's control socket is in a folder only the owner can open. Anything running as that person, agents included, can use it to pair a device, or to replace the token of an MCP server; it cannot read a token. The desktop app does not open the socket.

## Paired machines

This Mac can pair with Yokai on another Mac, which lists it as a paired device. Once paired, this Mac starts and drives threads there.

- **Over SSH** does all of it from here, with your own `ssh`, keys and known hosts, in batch mode: it asks for no password and accepts no new host key. It copies this checkout's files that Git does not ignore (so no `.env`, but any other untracked file) to `~/.yokai/app`, replacing what an earlier setup put there, runs `pnpm install --frozen-lockfile`, which fetches packages and runs their allowed build scripts, builds, installs the background service and turns on remote access. The pairing link comes back over the same connection, so there is no link to carry, and the other Mac is told to allow only after this Mac has claimed the code.
- The other Mac prints a link for this with `yokai pair`. It holds the one-time code and the SHA-256 fingerprint of that Mac's certificate. **The link is the trust**: take it from that Mac's own screen or a channel only you can write to. Someone who can swap the link can stand in for the Mac.
- Before anything is sent, the certificate must match the fingerprint and the address must be on a private network. A certificate that differs, at pairing or later, ends the connection, and there is no way to accept it: pair again.
- The other Mac still asks before it allows this one, as for a phone. Over SSH, this Mac answers, having the right to do anything there already.
- The token is kept in macOS Keychain. The address, name and fingerprint are kept in the profile, readable only by its owner, and so are the titles of that Mac's threads, which can echo prompts. Their conversations are not saved here. Removing the machine removes them.
- A change to the other Mac's address makes it a new certificate, so it has to be paired again.
- From this Mac you can read a remote thread's files and commit, push or discard there. Discarded files go to the other Mac's Trash. A terminal on a remote thread is a shell on the other Mac; it keeps running there after this Mac quits, until the thread is deleted or that Yokai quits. What it prints is shown only in this Mac's window, is taken only for a thread of that Mac, and is not passed to devices paired with this one.
- **A paired Mac gets what a paired phone gets**: it can do there whatever the person at that Mac can. Anything running as you on this Mac that can read the Keychain item has the same.
- Removing a machine here forgets its token. The other Mac lists this one until it is removed there.
- A paired device cannot list, set up, pair or remove machines. It is not shown this Mac's threads on other machines and cannot act on them, so nothing chains from one Mac through another.
- What the other Mac sends is validated like any input. The one thing it may ask of this Mac is a yes or no, such as whether to trust a folder; the question is shown with its name.
- A paired Mac or phone may ask this Mac for its projects' `origin` addresses (without any password in them) and may clone a repository into `~/Developer`. Only `https`, `http` and `ssh` addresses are accepted, into a folder that does not exist yet, with that Mac's own Git sign-in. Cloning runs no project code, and agents still start only once the folder is trusted.
- A paired Mac or phone can take a thread's conversation with its unpushed commits and uncommitted files, and can put such work into a new worktree of a project here. Files Git ignores, such as `.env`, are not included; other untracked files are, secrets among them. No Git hook of the receiving repository runs while the work is unpacked. The agent then reads and runs what arrived, as it would the project's own files.

## Mock agent sessions

The mock adapter runs local timers and returns static text with the supplied prompt. Its approval covers only a simulated action. The controller binds a decision to the session, active turn and one-time approval ID. Pending requests expire after 10 minutes or clear when the turn stops. Live operations are bounded in memory and transcript history is saved locally. The mock uses no provider credentials, commands, tools or network.

## Grok Build ACP

The service launches the selected CLI executable with a fixed argument array in the validated workspace folder, with auto-update and the shared leader process turned off. It forwards a short environment allowlist, plus `GROK_HOME` when set, and leaves sign-in to Grok Build. It calls `authenticate` only for the cached token or a configured API key, never for a sign-in that needs a browser. The ACP client advertises no filesystem or terminal operations and applies the shared tool policy below. Every `session/new` and resume sends `yoloMode: false` and the chosen `autoMode`, so an always-approve default in Grok's configuration does not decide for a Yokai thread. The mode picker never offers always-approve, and typed `/always-approve`, `/auto-review`, `/auto` and `/yolo` are refused before they reach Grok. **Auto** lets Grok Build decide what to run without asking. Grok Build may still invoke its own tools, apply its own allow rules and read its own configuration under the user's OS account. `--add-dir` widens what it may treat as project folders; the folders provide no OS isolation.

Yokai offers approval when Grok Build supplies concrete input or a diff, unique one-time option IDs and details within the display limit of 65,536 characters. Text an agent repeats as a diff is shown once. It rejects unsupported, oversized and ambiguous requests and never selects an always-allow option; a request refused for its size is reported in the thread. An open approval does not count against the prompt deadline. Decisions bind to the pending session and tool request. A subagent's request is labelled **Subagent**. Questions and plans are validated and size-limited like approvals; a plan over the limit is kept in planning. Grok Build's own permission policy governs operations that run without an ACP request. On Stop, Yokai sends `session/cancel` and terminates the CLI process if it does not settle in time. Already-performed actions and child processes independently spawned by the CLI are outside that guarantee.

## Cursor ACP

The service launches the selected `cursor-agent` with a fixed argument array in the validated workspace folder. It forwards the short environment allowlist plus `CURSOR_CONFIG_DIR` when set, never an API key, and leaves sign-in to Cursor. It never calls `authenticate`. It passes `--trust` for folders the person has trusted in Yokai (see [Folder trust](#folder-trust)). Requests from Cursor are validated, size-limited and bound to the running turn. Choosing a model for a thread also saves it as Cursor's own default, outside Yokai.

**Yokai does not control what Cursor runs without asking.** Cursor applies its own approval settings first: it edits project files without a request, and with an unrestricted approval mode it runs anything without one. The composer says so on every Cursor thread. Yokai does not read or change Cursor's configuration. Its Accept edits and Full access levels only answer requests Cursor does send, and `.cursor` is a protected folder that Accept edits still asks about.

Cursor reports a delete as an edit. Yokai keeps the tool call's own kind, so Accept edits still asks about deletes. A request that names no input shows Cursor's title for it. Approving it approves what Cursor then does, which the title may not describe fully.

**Q&A mode** is Cursor's Ask mode. Cursor enforces its read-only limit, not Yokai; Yokai only approves nothing by itself while it is on. A subagent's requests are accepted only for a session Cursor announced under this thread and only while it runs, and the approval names it as a subagent's.

A generated picture is read through one typed call that takes a thread, a reply and a path, and the service reads only a path that reply lists. The file must be a regular file at its direct path inside the thread's folders or Cursor's `projects` folder, start like a PNG, JPEG, GIF or WebP and be at most 8 MiB. The renderer receives it as a `data:` URL and gets no file access.

## Confirmations

Yokai asks before trusting a folder, installing a tool or removing a saved token. The service asks for it, and main draws the question with the workbench's own components in a separate view over the window, which has its own page and no preload, and only main reads the answer. The workbench page can start these actions but cannot agree to them. Only a clear yes agrees to anything. Closing the window or losing the view counts as no. A question that cannot be shown, or whose answer is malformed, fails: nothing is agreed to, and trust saved earlier is kept. That trust is also kept when a question ends because Yokai is closing or the service crashed.

## Folder trust

Yokai runs Claude Code, Codex, Grok Build and Cursor in a person's folder only after they have trusted it. Before a thread is created, resumed, forked, continued from its transcript or switched to another agent, Yokai shows a [confirmation](#confirmations) listing the folders not yet trusted, with Cancel focused. The answer covers every provider and is stored by exact canonical path in `trusted-folders.json` under the Electron profile; it does not extend to parent or child folders. The renderer can neither grant nor read it, and an unreadable file trusts nothing. Listing models and commands never asks: for a folder not yet trusted it runs in an empty folder Yokai creates, as titles and summaries always do. Ollama and LM Studio have no folder access and ask nothing.

A thread with no project works in a new, empty folder that Yokai makes under `~/.yokai/threads`, readable only by the user. A direct child of that folder counts as trusted without a question and is not listed with the trusted folders. Anything in it was put there by an agent or the person, so settings an agent writes there, with the approval its access level needs, take effect the next time that thread's agent starts. Folders inside one are not covered. Deleting a thread removes its folder only while it is empty.

Trust lets a folder's own settings take effect, which can include hooks, MCP servers and permission rules that run with the user's account. It is a consent step, not a sandbox.

The question lists what the service found in the folder. The service only reads: at most 256 KiB a file and 5 seconds a folder, with Git's hooks and filters off. It reads `.claude/settings.json` and `settings.local.json`, `.mcp.json`, `.codex/hooks.json` and `config.toml`, `.cursor/hooks.json`, `mcp.json` and `cli.json`, `.grok/hooks/*.json` and `config.toml`, and the repository's Git hooks, including Husky's. Text from these files has hidden and reordering characters escaped, and says when it is cut short. A file that cannot be read or has an unexpected shape is named in the question. The list helps the person decide and is not a limit: plugins, skills, instructions, settings of parent folders, Git filters and anything added later are not in it.

- **Claude Code** loads the project's settings, `.mcp.json`, hooks and skills. Its documentation says it shows no trust dialog of its own under the Agent SDK, so Yokai's is the only one, and that it still ignores a project's `allow` rules until Claude Code itself trusts the folder.
- **Codex** receives `projects.<folder>.trust_level = "trusted"` in the thread's config, which loads that folder's `.codex` without writing to the Codex config. A `.codex` at a repository root above the folder stays off. Codex reads `AGENTS.md` either way.
- **Grok Build** is launched with `--trust`, which it records in its own `trusted_folders.toml` for the first project folder.
- **Cursor** is launched with `--trust`, which it records under `~/.cursor/projects` for each folder. It opens no session without this, so it also gets the flag for Yokai's empty folders.

## Access levels

The renderer sends one of `ask`, `edit`, `auto` or `full`; the service validates it, keeps it with the thread and alone decides what it approves. Every thread starts at Ask. Accept edits approves a request only when the adapter identified it as file edits and every path, after following links, is inside a project folder. A path with `..`, a link to a missing file, and anything under `.git`, `.claude`, `.codex`, `.cursor`, `.grok`, `.agents` or `.mcp.json` still asks, so an agent cannot widen its own permissions. Auto approves nothing in Yokai: the agent's own classifier decides what to send.

The approval card's readable layout is built in the service from the same request the agent sent. It carries every argument that changes what would happen; when it cannot (content of an unknown kind, more than the card holds, or characters that hide or reorder text), the card shows the request as it arrived. The full request stays one click away. **Allow all edits** is offered only when Accept edits would approve that very edit, and the service refuses it for any other request. It raises the thread's access level; it is not a saved grant.

Full access approves every command and edit the agent asks about, anywhere the person's account reaches, including when a file or page the agent read tells it to. It is one explicit choice, marked by the danger color and shield on its chip, and it is not saved: after a restart the thread is at Ask. Plans, questions and MCP tools ask at every level, and Yokai approves nothing while a plan is being made. Every approval is one-time. A request Yokai answers is not shown, so the card's size limit does not apply to it; the call still appears in the activity timeline. Where managed settings or an agent rule a level out, it asks instead.

Yokai can only answer what an agent sends it. Each agent runs its own read-only commands and anything its allow rules cover without asking, and Grok Build also runs `mkdir` and `touch`, at every level including Ask.

## Codex App Server

The renderer can request planning with a boolean flag. The desktop constructs the collaboration settings and requests the read-only Codex sandbox with network access disabled for that turn. Existing approval checks still apply. Yokai approves nothing by itself while a plan is being made. Implementing a proposal sends a normal follow-up at the thread's access level and grants no additional permissions.

The fork request accepts only local request, session and turn UUIDs. The desktop resolves the native IDs from private resume data and revalidates workspace roots before and after forking. The fork connects read-only and starts at the Ask access level. It carries over no approvals. Both threads share the same files, so changes made in one are visible in the other.

The service launches the selected Codex CLI with an allowlisted environment and private stdio. Start and resume require read-only sandboxing, on-request approvals and the user as reviewer. Regular turns follow the thread's access level: Ask and Accept edits send `untrusted`, so every patch and any command Codex does not know to be harmless reaches Yokai; Auto sends `on-request` with Codex's `auto_review` reviewer; Full access runs commands with no Codex sandbox or approval prompts. Where managed requirements rule a level out, the turn asks instead. Permission profiles are not used. Planning, title generation and context summaries always request the read-only sandbox. Codex enforces the policy. Yokai only accepts one-time approvals with reviewable commands or matching file changes. Unknown requests, missing details, persistent grants and oversized requests receive no approval.

Codex child approvals require a known, active child and a running parent turn. They use the same one-time decisions and detail limits as root approvals. Queued requests expire with their assignment. Background Stop uses a local identifier mapped to a provider task in that thread. The renderer receives no process handle, terminal access or arbitrary RPC method. Task output is displayed as plain text. Yokai ignores provider-supplied output file paths.

## Claude Code

Yokai drives the person's installed `claude` through the Claude Agent SDK, so Claude Code keeps its own sign-in and configured permissions. Yokai never reads, stores or forwards Claude credentials or API-key environment variables; the launch environment adds only the OS account name so Claude Code can use its normal macOS Keychain lookup. Yokai names the permission mode of every session (`default`, `plan` or `auto`), never sets `allowDangerouslySkipPermissions` and never asks for a bypass mode. Every tool call, plan and question goes through `canUseTool` and the same one-time approval rules as the other providers. In Auto, Claude Code runs some operations without asking, and its allow rules can at any level, so no Yokai approval card appears for them. Approving a plan returns to the thread's access level. Yokai's own tools reach Claude over a session-scoped loopback MCP server, allowed as a group because the registry asks for approval on every call. A question is untrusted text from the agent or an MCP server, is shown only if it fits the limits in full, and its answers are saved with the thread, so secrets should not be typed into one. Attachments are files the person picked, pasted or dropped: the renderer sends their bytes, never a path, and the service checks their types, sizes and count. Only the two message actions may exceed the 64 KB request budget, up to 12 MB. The bytes are not saved; image thumbnails live in memory, which is why the page allows `img-src data:`. Titles and summaries run with no tools, no MCP servers and no saved session. The `claude` process and its tools run with the user's OS permissions.

**Open risk:** Anthropic's published terms on using a Claude subscription sign-in from a third-party application are unclear. Settle this before distributing Yokai, and tell people what Yokai drives and which account it uses.

## Model settings lookup

Codex previews use `model/list`, `configRequirements/read` and `permissionProfile/list`. Listing Grok Build models launches a short-lived ACP process in the temporary directory and reads its `initialize` response. The lookup creates no agent session and submits no prompt or Yokai tool definitions. The agent process runs with its normal OS access.

## Provider session resumption

The local workbench database can hold opaque provider session IDs and canonical workspace roots. Its full-text index contains thread titles, prompts, and response text. The preload accepts only a Yokai thread ID for resumption. The service checks that the saved scope still matches the registered project or original standalone directory and checks again before enabling Send. Removing a project invalidates its resume bindings. Yokai never restores an approval grant from history, and approvals during reconnect have no active turn to authorize them. The provider controls transcript retention, permissions, and any provider-managed background work.

When an agent generates a thread title, Yokai sends bounded excerpts of the first completed exchange in a separate request. Native models receive no tool definitions. External agents start in a temporary empty workspace with no additional roots or Yokai tools, and Yokai denies permission requests. The provider retains control of its own tools and permissions.

Saved edit diffs include bounded before-and-after text and file paths in the local workbench database. Activity file previews resolve a recorded path against the thread’s registered project folders or selected standalone workspace. The renderer supplies the thread, turn, tool call and recorded path. Files tree requests use the registered project or thread ID and list one directory at a time. The host checks workspace containment and canonical paths, skips symbolic links, and returns bounded directory entries and read-only UTF-8 previews through IPC.

Transcript continuation requires an explicit send. The service builds the context from local saved prompt and reply text and resolves workspace roots through the normal project or standalone folder checks. The renderer supplies the thread ID and new message. Saved approval grants, tool records, and provider session IDs stay out of the context. The agent handles the included transcript text under its usual provider policies.

Context summaries are derived from prompt and reply text. Native summarization uses the configured model without tool definitions. External recovery sends older prompt and reply text to the same provider in a separate temporary workspace without Yokai tools or restored approvals. Yokai supplies the generated summary as historical context for the next user message. The provider process runs with its usual operating-system permissions. An external turn that ended at the context limit requires a new user message before recovery starts. Past tool approvals remain bound to their original turns.

## Provider settings

Only the trusted workbench can request a native executable chooser, and the request identifies the provider alone. The service validates the chosen file, saves its path, and uses it for new provider connections. The preload exposes no arbitrary path setter, credential fields or host overrides. Local model settings accept a model identifier and a valid loopback port. Provider authentication stays with the installed CLI or local service.

## Provider installs, sign-in and updates

Yokai installs or updates only on request, after a [confirmation](#confirmations) that shows the command and has Cancel focused. The preload accepts a provider ID from a fixed list, never a command, path or URL.

**Install runs a downloaded shell script.** For Claude Code, Codex, Cursor and Grok Build, Yokai runs the vendor's published `curl … | bash` or `| sh` command. The script is downloaded when it runs, can change at any time, is not reviewed or pinned by Yokai, and runs with the user's full OS access. Some vendor scripts check a checksum of what they download (Claude Code and Codex did when read on December 16, 2026) and some do not (Cursor and Grok Build). They may also edit shell startup files. Ollama and LM Studio are not installed by Yokai; it opens their download pages.

**Updates** run the agent's own `update` command. The provider's page or the updates dialog names it, and the service asks again before running it. Yokai does not update a chosen executable.

**Sign in** runs the agent's own login command, which opens the browser, without a further confirmation. To show whether an agent is signed in, Yokai runs its status command (`claude auth status`, `codex login status`, `cursor-agent status`, `grok models`) and keeps only signed in, signed out or unknown. Account details in that output are dropped and never logged or sent to the renderer.

**Version checks** run when Yokai starts and once a day while **Notify me about updates** is on, and on **Check for updates**. For each installed, enabled agent, the service requests the vendor's version file, or for Cursor its install script, which is read and not run. `YOKAI_UPDATE_CHECKS=off` stops the automatic ones.

These processes have no terminal, run in their own process group, and receive a short environment list that omits API keys. Their output is never shown; failures report an exit code. Cancelling or quitting terminates the group, and files already written can remain. Tests use a fake `curl`, fake agents and a fake version source.

## Updates of Yokai

[Updating](architecture.md#updating-yokai) replaces the program that everything else trusts, so:

- The addresses are fixed in the code: GitHub's API for this repository's latest release, and that release's own ZIP. The page sends no address, version or file name, and the requests say nothing about the person or this copy.
- The size and SHA-256 must match what GitHub published, which catches a damaged download. The signature is what protects against someone who can change the release: Squirrel refuses an app that does not meet the running one's signing requirement, which names the bundle and the Apple developer team.
- Nothing is downloaded, installed or restarted without the person choosing it. The question about a running turn is main's own.
- The release notes are drawn like a reply: no scripts, and links open in the browser.

Automatic checks stop with **Check for updates automatically** or `YOKAI_UPDATE_CHECKS=off`. Tests use a made-up release and updater.

## Native models

The native adapter sends chat only to an explicitly configured IPv4 loopback port and does not follow HTTP redirects or use API keys. Ollama and LM Studio run independently of Yokai and control how they serve their configured models. Enable Ollama's local-only mode if prompts must stay on the machine. The model receives recent conversation text and schemas for enabled tools declared side-effect-free. Tool approval lists exact validated arguments and targets one invocation. The session registry checks that the tool is still available before dispatch, and validates its input. The model receives tool results only after approved execution. Project association grants no filesystem or terminal capabilities. [Ollama local-only mode](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)

## Shared external tools

Each eligible external agent session gets an ephemeral IPv4 loopback listener and a random bearer token sent in the session MCP configuration. The endpoint checks the token, expected Host and absence of an Origin header. Yokai keeps the token in memory. The bridge limits request size, catalog size, result size, and attempts per active turn. It permits only one call in flight per turn. A call requires input validation and one-time approval before the registry rechecks tool availability and calls the server. Requests during setup, reconnection or idle time cannot execute tools. Ending a turn or losing the request connection cancels pending approvals. Closing the adapter closes its listener.

The bridge controls only calls into Yokai's registry. External agents manage their own tools and provider permissions. Connected agents may include approved tool results in their provider context.

## Local project folders

Project registration accepts only directory selections made through the native picker. The service holds a bounded draft of canonical paths and gives the renderer opaque IDs and display labels. Saving resolves the IDs against the current draft and checks the paths again. For a project thread, the renderer supplies only the thread or project ID. The service resolves it to the folders the thread started with, or the project's, and rechecks all canonical roots. Editing a project takes only its own folder IDs and new picker selections, and does not take a folder away from a started thread: remove the project to do that. Removing a project updates the registry and clears thread membership. Existing processes retain their original roots for the current launch. Registering a project enables the narrow project skill lookup below.

## Uncommitted changes

The Changes tab runs the installed `git` in the service, only in the thread's or project's own folders. This section is about reading; see [Git actions](#git-actions) for writing. The renderer names a thread or project, never a folder or a Git argument. A repository is untrusted data whose config can name programs to run, so Yokai reads with plumbing and listing commands (`rev-parse`, `config`, `diff-index`, `diff-files`, `ls-files`, `cat-file`, `symbolic-ref`, `for-each-ref`, `rev-list`, `log`, `diff-tree`, `remote`), with fsmonitor, hooks, transports and lazy fetching off, inherited `GIT_*` variables removed, submodules not entered, and every content filter the repository itself configures emptied. Filters from the person's own global or system config still run. No command here writes to the repository. Working files are read through the same bounded reader as previews: links are not followed, and only UTF-8 text is returned. Opening a commit reads it the same way, by its hash, and returns only the files inside the workspace's folders. A response holds at most 100 files, 256 KiB a file and 2 MiB in all, and each command times out after 10 seconds.

This narrows what reading a repository can do. It is not a sandbox: a flaw in Git itself would run with the desktop app's rights.

## Copies for Undo

Copies of a thread's files are in `workbench/snapshots` in the profile, in folders only the person's account can read. They hold every file Git does not ignore, including untracked ones, so a secret that is not ignored is in them until the thread is deleted. They never leave the Mac.

The stores are read and written with the person's and the system's Git config, hooks, attributes and filters off, and inherited `GIT_*` variables dropped. The person's repository is only listed, under the rules in [Uncommitted changes](#uncommitted-changes). The renderer names a thread, a turn and absolute paths, and a path counts only if the plan made in the service has it. Nothing is written or deleted through a linked folder. No agent is offered undo.

## Git actions

Initialize, commit, push, pull, fetch, switch, stash, discard, undo, revert and conflict steps run only when the person asks in the window. The one exception is the timed fetch of **Settings → Git**: it is off by default, runs only in folders already trusted and changes no branch or file. No agent is offered these actions. The renderer sends a thread or project, one of its repositories, a named action, file paths, branch names, commit hashes and a message, never Git arguments. Paths must be inside the repository and one of the workspace's folders and are read literally; branch names are checked by Git and cannot start with `-`.

These actions run with the person's own Git config, so the repository's hooks, filters and remote helpers run with their account. Every action but `init` needs the folder to be trusted. Git never prompts, and Yokai stores no credentials. Actions that change files are refused while an agent turn runs in the repository; commit, push and fetch are not. Discarding a file Git has no copy of moves it to the Trash first and then has Git forget it, so an interruption never leaves it in neither place. Force push and `reset --hard` are not offered. **Open pull request** opens a compare page built from the remote's host and path, without any credentials in the remote URL.

An empty commit message is written by the thread's agent, or the helper model set in Settings. The person's commit message prompt (or the default one) and the diff of the checked files, cut at 12,000 characters, are sent to that provider. It is read with the repository's filters emptied.

## Branch names

The uncommitted-changes read also asks Git which branch each folder is on, with `git symbolic-ref --short HEAD` under the same hardening: no hooks, no fsmonitor, no repository filters and no network. Nothing is written.

## File search

**Search files** walks the thread's or project's own folders in the service. It reads names only, never contents, does not follow links, stops after 20,000 entries or a cancelled request, and returns at most 100 files. The renderer sends a thread or project and the text to match, never a folder.

The command palette uses the same workspace scope and file reader as the Files pane. Its local history stores item identifiers, including workspace IDs and file paths for recent and pinned files. Search text, snippets and file contents are excluded. Saved paths still go through the desktop workspace checks when opened.

## Project skills

The workbench sends project and folder IDs plus a single skill directory name. The service looks only in registered source folders at `.agents/skills/<name>/SKILL.md`, rejects symlink paths, and bounds directory scanning and file size. It verifies the file identity and its resolved directory around the read. Companion files and scripts are outside this lookup. Yokai displays skill files as plain text and adds them to the editable draft only when requested. The usual Send action transfers the draft to the chosen agent and records it in local history. Treat the text in project skills as untrusted before deciding to send it.

## Terminal

The Terminal tab is the main place where the renderer sends text that runs: keystrokes go to a shell with the user's own account and environment. Code that took over the workbench window could therefore run commands as the user. It is limited as follows.

- Only the workbench window's main frame can call the operations, under the same checks and size limits as other calls.
- The renderer names a thread and one of four slots. The service chooses the program from the launch environment and the folder from its own records; no path, program, argument or variable is accepted.
- Output is drawn as text by xterm.js. Links in output do not open, and escape sequences cannot write the clipboard.
- Output stays in memory, at most 256 KB per shell. It is not saved, logged or sent to a model until the person puts it in a message and sends it. Then the text and its command line go to that agent's provider, and stay with the thread as readable text, so a secret in either does too. Agents have no access to terminals, except to the output of the [dev server](#dev-server).
- The shell hook reports commands and exit codes inside the output, so any program can print a false report. A report is only shown: it names a tab or offers **Explain** and **Fix**, which fill the message box. It never runs, opens or sends anything.
- The hook changes the start of a zsh or bash through its environment, and edits none of the person's files.
- The shell receives the launch environment without `ELECTRON_*`, `YOKAI_*`, `npm_*` and `NODE_OPTIONS`.
- The content security policy is unchanged. xterm.js's own style elements are applied as constructed stylesheets while it opens.

A shell is not sandboxed, and a program it leaves running in the background can outlive Yokai.

**Run** on a shell code block in a reply opens a new terminal and runs the block at once, with no further confirmation. The text comes from an agent and may have been steered by what it read, so read it before pressing. The button appears only in a finished reply, and refuses a block holding control characters or marks that reorder text.

## Dev server

A project's dev server is a command the person saved, and runs with their account and without a sandbox. It comes only from the project's settings in the app profile, never from the repository. Starting it names a thread and nothing else; the service finds the command and the folder. It gets the same cleaned environment as a shell, and its output tab has a terminal's limits. A paired device could change and start it, as it can already use a terminal.

- `dev_server_read` gives an agent the state and at most 12,000 characters of the newest output, without asking. The output can hold what the project prints, secrets included, and goes to the agent's provider. It is marked as information, not instructions, which a model may still disregard.
- `dev_server_start` takes no input. It is approved as a command, so only Full access starts it without a card. The card shows the command, and the start is refused if the saved command has changed since.
- An agent that can edit the project can change what the command runs, such as a script in `package.json`. The approval is for the command, not for what is behind it.

## Agent replies

A reply is untrusted text. The WebAssembly parser keeps only listed raw HTML tags, and the result is cut again to an allow list (`hast-util-sanitize`, GitHub's schema), so scripts, handlers and styles are removed. The parser's math is SVG, held to its drawing elements, with no links or handlers.

The workbench policy includes `'wasm-unsafe-eval'` so the parser can compile. It does not allow `eval` or running text as JavaScript, but code already running in the window could compile WebAssembly of its own.

Mermaid styles its drawing inline, which the workbench's policy refuses. It runs in `diagram.html`, one of the two frames the workbench holds, under a policy of its own that allows inline styles and its own scripts and nothing else. The SVG it returns is shown as a picture, so nothing in it runs. That frame shares the window's origin and is trusted code of the app; it is not a sandbox.

`yokai_docs` needs no approval because it reads only the Markdown files in `docs/`. A page name is looked up among the files already loaded and never becomes a path, and a query is matched as plain words. What it returns goes to the agent's provider, like any other tool result.

A page an agent sends to `show_html` is untrusted code, and it runs. It is written into `visual.html` in a frame sandboxed to `allow-scripts` alone, so it has an origin of its own: it cannot read the workbench, its storage or the preload bridge. Its policy loads nothing (`default-src 'none'`, with inline script and style and `data:` pictures and fonts), main refuses to navigate the frame anywhere but the app's two frame pages, DNS prefetching is off, and WebRTC's connection objects are removed and its UDP held to a proxy. Those last two are measures, not a guarantee: a page determined to signal out through a channel the policy does not cover may find one, so treat what a page is given as something it could leak. It can use the processor and memory while its turn is on screen, and, once the person has clicked or typed in it, for as long as its thread is open (the page reports that itself, so it can claim it); no limit is placed on that. The expanded view uses the same sandboxed frame. The workbench checks the sending window before accepting a height update or a request to close that page’s modal. A page can also ask to put text in the message box (`yokai.ask`). The text is cut to 2,000 characters, appended to the draft and never sent, so the person reads it first; it is still untrusted text that a person could send without reading. A link a page clicks, and a script error it raises, are sent to the workbench as messages from that frame. Only an http or https address without credentials is accepted, it is shown in full, and it opens in the system browser only after the person presses **Open in browser**. Error text is shown as plain text, cut to 300 characters. The tool asks for no approval, since it changes only the thread.

A picture in the thread's folders is read by the service under the file preview rules. A picture on the web is fetched only when **Load picture** is pressed, after its address is shown, because an address can carry what an agent has read. The service fetches it without cookies, over https, up to 8 MiB, following at most three redirects, and refuses loopback and private network addresses. A name that changes its address between that check and the request is not guarded against.

## Other threads

The `thread_` tools let an agent read the other threads of its project.

- **Nothing is asked,** at any access level. What an agent reads goes to its provider, also from threads held with another provider's agent, and with any secret in a message. The reply shows each call.
- **The service takes the project from the thread that asks.** A thread of another project, a deleted one and one that never was get the same answer. Threads of paired Macs are not included.
- **A thread cannot read itself.** After a change of agent the earlier conversation is given only through **Include it**.
- **Nothing is changed.** There is no tool to start, write in, rename or delete a thread.
- What a thread says is marked as information, not instructions, which a model may still disregard. A page one agent read can reach another through a reply.
- It is not a barrier. An agent that may run commands can read Yokai's database as any program of the person can.

## Web pages

Pages in a Browser tab are untrusted. Each runs sandboxed and context isolated, with no Node, no preload and no link to the workbench.

- Every permission a site can ask for is refused: camera, microphone, location, notifications, devices and the rest. Downloads are refused, and a page can go only to http and https addresses. A page may open another tab only just after a click or a key.
- Open tabs' addresses are kept in the profile, readable only by the person's account, and never one with a user name or password in it. An address can still hold a token a site put there.
- An agent may read the method, address and status of a page's requests on a site it may use, without headers or bodies. The query of an address on another computer is left out, as it may hold keys.
- A picked element is the page's own content, marked so for the agent. It is read in a world of Yokai's own, without the values of password and hidden fields, scripts or styles, and goes nowhere until the message is sent.
- Terminal output can make only this computer's own addresses clickable, and a link goes where its text says. Links hidden behind other text do nothing. Text shaped like a file path is a link too. It opens in Files, which reads only the thread's folders and refuses any other path.
- Pages share one persistent session, apart from the workbench's. Sign-ins last across threads and restarts until **Clear browsing data**. Yokai never reads cookies or passwords from another browser. The session's files are protected as the rest of the profile is, by the person's account on the Mac.
- An agent may use a site only after the person allows it, once for each site in each thread. A site is a scheme, host and port; with or without `www.` is the same one, and allowing its http address allows its https one. The answer lasts until Yokai quits. A redirect or a link to another site asks again. A refusal holds for the rest of the turn. Full access does not ask, and this computer's own addresses are never asked about, so an agent can use whatever runs there.
- The question comes before an agent is told anything of a site, but a link it clicks or a redirect it meets has by then been requested, with the person's cookies.
- On an allowed site the agent acts as the person wherever they are signed in. It is told to ask before spending, sending, publishing or deleting; that is an instruction, not a control. **Take over** stops it on the page.
- What a page says reaches the agent marked as the page's own content. That lowers the risk of prompt injection and does not remove it. The values of password fields are not given to agents, but other fields are.
- Claude Code, Codex, Cursor and Grok Build may ask before using any MCP tool. For Yokai's own browser tools, known by their exact names, Yokai answers yes, since it asks about the site itself.

## Preferences and app actions

The service owns preferences in `workbench/preferences.json` and validates every change against a strict schema. Full access cannot be saved as a default.

The renderer can list trusted folders and revoke trust, which stops that folder's runs. It cannot grant trust. Export, delete all, reset and token removal ask through a confirmation or a native folder chooser. Opening in an editor takes a thread or project and a path to a file inside its folders, or no path for the folders themselves, and never hands the file to the system's default handler for execution.

Saved instructions are added to prompts sent to the chosen provider. Notifications carry thread titles. Diagnostics hold versions and provider status, without paths, prompts or tokens. `logs/main.log` records starts and failures and rotates at 512 KB.

**Installed fonts.** Main refuses every web permission of the workbench's session except `local-fonts`, and that only to the main window's own page, so that Settings can list font families. Web pages use another session and get none. The names stay in the window; only the chosen one is saved, checked so that it cannot leave its quotes in the style sheet.

## Git providers

The [Pull requests tab](git-providers.md) acts on GitHub and GitLab with the person's own account, through `gh` and `glab`.

- **Sign-in.** The tools hold it. Yokai never reads, asks for or passes a token: variables such as `GH_TOKEN` are left out of what the tools are started with, so a sign-in that exists only there is not used.
- **Writes** are a comment, an approval, a revoked approval, a merge and a new request. Each needs a press by the person. Approving, revoking and merging bind the request and commit from the service's copy of the screen, not from the window. Approving asks first. Merging asks in its own dialog, drawn in the window, which names the request, its target and whether the branch on the host is deleted; the service keeps what the dialog was about and takes only the method, message and switch from the window. A write is never tried again by itself.
- **Pushing** and fetching a request's commits run the person's Git with the repository's hooks, so the folder must be trusted. A push names one branch, is never forced and sends no tags. A fetched commit must be the one the host named.
- **What the host sends** is untrusted text. It is checked and cut to size in the service, drawn as text or cleaned markdown, and its pictures are never fetched.
- **Background reads.** A thread's open requests are read every minute or every five, without a press, from the host of its folder's `origin`. This starts only after the thread opened a request or, in a worktree, ran a turn. An address in a reply is read only when it belongs to that same project.
- **What the tools print** as an error can hold addresses or tokens, so it is neither shown nor logged.
- `origin` decides which host is asked. A repository from someone else can name any host, and opening the tab then has the tool contact it. The tools send a sign-in only to a host the person signed in to.
- No agent is offered any of this. An agent with a terminal can still run `gh` itself, under its access level.

## Agent reviews

A review reads someone else's code. The service asks the person each time, naming the agent, the model when one was chosen, and what limits it. The service accepts only a model it offered for that agent.

**The copy.** The commit is checked out through an empty temporary repository that borrows the project's objects, so no configuration, filter or hook of the project or the person runs, and nothing is written to the project. Symbolic links become plain files. Agent settings and instruction files (`.claude`, `.codex`, `.cursor`, `.grok`, `.agents`, `.mcp.json`, `AGENTS.md`, `CLAUDE.md` and their variants) are removed at every depth, along with `.git`. The folder is removed when the run ends, and leftovers at the next launch.

**The agent.** Every approval is refused, and no Yokai tool is offered.

| Agent | Limit | Enforced by |
| --- | --- | --- |
| Claude Code | `Read`, `Grep` and `Glob` only, `dontAsk`, no settings, hooks or MCP, no reads outside the copy | Claude Code |
| Codex | Read-only sandbox without network; the person's MCP servers, apps, plugins and web search off | Codex |
| Cursor | Sandbox and Q&A mode | Cursor |
| Grok Build | `strict` sandbox, `dontAsk`, no folder trust | Grok Build |
| Ollama, LM Studio | Only list, read and search tools over the copy; a model without tools gets the changed files | Yokai |

**What this does not cover.**

- Codex can read files outside the copy.
- Cursor and Grok Build keep the person's own settings, including allowed commands and MCP servers. Text in a change could try to use them.
- Grok Build's `strict` sandbox still reads system folders, on macOS also `/private` and `~/Library`, and writes temporary folders. `minimal` is narrower, but its file tools did not run.
- Grok Build on macOS limits the network only through proxy settings.
- One live review each was checked on 2026-12-22 on macOS: Cursor 2026.12.15 and Grok Build 1.0.116. It showed that they start and read the copy, not that their sandboxes hold.
- The code is sent to the chosen agent's model, except with a local one.

## Agent text

With **Agent writes the title and description** on, as it is by default, opening the form for a new pull request sends the branch's commit messages and diff to the person's helper model, or the agent last used, which drafts the title and description. There is no separate question for it. The run is locked down as a review is, in an empty folder: every approval refused, a time limit, one at a time. Claude Code and local models are offered no tools; Codex has its read-only sandbox without network and the person's MCP servers, apps, plugins and web search off; Grok Build and Cursor start in the sandbox they review in, without folder trust for Grok Build.

**What this does not cover.** Cursor and Grok Build keep the person's own settings, including commands and MCP servers already allowed, so text in what is sent could try to use them. The text leaves this computer unless a local model is used.
