# Implementation roadmap

## Current integration direction

[Third-party MCP servers](MCP.md) replace the original extension distribution plan. Only GitLab retains a private worker. The milestones below record the earlier design and delivery history.

## Milestone 1 — desktop + extension vertical slice (start here)
- Initialize pnpm workspace with Electron, React, Vite, strict TS and tests. Keep package count small.
- Build minimal workbench and command palette; secure typed preload IPC.
- Define versioned manifest, command/view/tool contracts and RPC messages; validate at runtime.
- Discover and explicitly trust a local sample extension; run it in a separate supervised process; activate on command or view access; dispose on disable.
- Sample extension contributes a command, simple declarative view and deterministic echo tool. Core can invoke the tool without an LLM.
- Tests: manifest invalidity, duplicate IDs, command execution, tool schema rejection, disable cleanup, host crash, IPC validation. Add smoke test for desktop if environment supports it.
- Document setup, build/test commands and known trust limitations.

Acceptance: app launches; sample command changes visible state; view is contributed from manifest; tool returns a validated result; disabling removes contributions; no rebuild of core required. Report any GUI smoke test not run.

## Milestone 2 — external agents
Implement mock agent adapter first, then real ACP integration, local discovery, session UI, streaming, cancellation and permissions. Validate Claude Code, Codex, Grok Build and Cursor independently; retain optional capabilities. Introduce persistence as needed.

## Milestone 3 — native models and shared tools
Native model adapter, bounded loop, tool registry policy, MCP bridge and credential broker. Test one tool across native and external agent. Add second model provider to validate abstraction.

## Milestone 4 — integrations
GitHub, Jira, GitLab as first-party extensions. Read-only retrieval first. Support failures, pagination and retries safely.

## Milestone 5 — ecosystem
Skills, manual workflows, packaged extensions, dev tooling and documentation. Later add remote access to the Yokai service, scheduler, triggers, stronger isolation, registry and distribution. Design durable workflow runs and webhook security before enabling unattended actions.

## Milestone 1 delivery

The Electron workbench, public SDK v1, local extension lifecycle and Hello Yokai are implemented. The sample runs through the same consent and SDK path as a third-party folder. Setup and verification commands are in the [README](../README.md).

Home runs mock sessions and connects Codex through App Server, Grok Build and Cursor through ACP v1, and Claude Code through the Claude Agent SDK. Cursor was checked against release 2026.12.15. Before the Codex migration, signed-in Cursor and Codex smoke tests verified model discovery, a plain-text turn from a disposable project, and transcript restoration after an Electron restart. Automated checks use fake ACP processes, a fake Codex server and a fake Agent SDK. Yokai can resume completed external-agent sessions after a restart when the provider retains the session and the original workspace roots still match. Signed-in Claude Code, Codex and Cursor smoke tests verified recall from the original provider session. Cursor has since become Grok Build, checked in part against a signed-in CLI. The first Milestone 3 slice adds an opt-in Ollama provider and a bounded native model loop. Hello Yokai Echo runs through the existing registry after explicit approval. LM Studio is the second provider under the same contract. The shared tool registry is available to external ACP agents that advertise HTTP MCP support through a per-session bridge. Calls use one-time approval and the same registry path as native calls. The first credential broker slice stores a token in macOS Keychain and supplies one scoped read-only HTTPS request to a declared extension command. Automated tests use an in-memory credential store and a simulated service.

The side pane has a live browser that the person and external agents share, with one question for each site in a thread ([architecture](ARCHITECTURE.md#browser)). It is desktop only. Local models, paired devices and file uploads are not covered yet.

## Milestone 4 delivery

A GitLab extension shows the open project's merge requests in a **GitLab** tab of the right pane, read through the person's signed in `glab`: the list, an **Overview** with what is left before the merge and the comments beside their code, and the **Changes**. What was read is kept in memory, shown at once and read again behind the screen. One of the person's agents, with the model they choose, reads an open request in a clean copy; its findings stand under their files and the chosen ones go to the thread. A request can be commented on and approved, and the checked out branch can be pushed and opened as a new request, with a title and description the person’s agent drafts.

The first GitHub extension reads one pull request’s title, head SHA and unified diff from its extension page. It uses the scoped credential broker and rechecks the head and base SHAs after fetching the diff. The Jira Cloud extension reads an issue’s summary, status and description.

## Milestone 5 delivery

The first slice adds project-local skill discovery and explicit draft insertion in the desktop workbench. Manual workflows, packaged extensions and distribution remain separate slices.

## Yokai service

Step 1 is done on macOS: the backend runs in its own process, which the desktop app starts, restarts after a crash and stops ([architecture](ARCHITECTURE.md#service)). The desktop app is its only workbench client.

Step 2 is built on macOS: remote access on the local network with QR pairing, in the desktop app or headless ([architecture](ARCHITECTURE.md#remote-access)). A real iPhone or Android phone has paired with it.

Phone and web client ([design](superpowers/specs/2026-12-24-phone-client-design.md)): part 1 is built. A paired device runs the desktop app, with threads, projects, prompts, approvals and questions shaped for a phone; the owner has tried it on their phone. Part 2 is built: files, Changes, Git and the terminal on a phone, not yet tried on a real one. Part 3 is built: settings and extensions on a phone, Mac-only buttons left out, and `yokai token` for a Mac with no screen. The owner has tried it on their phone; sign-in and tokens have not been tried on a headless Mac. The native-style phone layout is being built one room at a time: the three rooms, the chat, the threads, the workspace and Settings are built, not yet all tried on a real phone. Linux follows.
