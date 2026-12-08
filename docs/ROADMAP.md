# Implementation roadmap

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
Implement mock agent adapter first, then real ACP integration, local discovery, session UI, streaming, cancellation and permissions. Validate Claude Code, Codex and Cursor independently; retain optional capabilities. Introduce persistence as needed.

## Milestone 3 — native models and shared tools
Native model adapter, bounded loop, tool registry policy, MCP bridge and credential broker. Test one tool across native and external agent. Add second model provider to validate abstraction.

## Milestone 4 — integrations
GitHub, Jira, GitLab as first-party extensions. Read-only retrieval first. Review workflow fetches diff and issue requirements, produces actionable findings, requests approval before submitting comments. Validate against PR head SHA before posting. Support failures, pagination and retries safely.

## Milestone 5 — ecosystem
Skills, manual workflows, packaged extensions, dev tooling and documentation. Later add daemon, scheduler, triggers, stronger isolation, registry and distribution. Design durable workflow runs and webhook security before enabling unattended actions.

## Milestone 1 delivery

The Electron workbench, public SDK v1, local extension lifecycle and Hello Yokai are implemented. The sample runs through the same consent and SDK path as a third-party folder. Setup and verification commands are in the [README](../README.md).

Home can run mock sessions and connect Cursor CLI through ACP v1. The local CLI handshake has been verified. Streaming, approval, cancellation and disconnect handling pass against a fake ACP process. Next, verify a signed-in Cursor turn in a disposable workspace, then add the next provider behind the same session interface.
