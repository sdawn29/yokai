# Product requirements

## Confirmed direction
- Name: Yokai.
- Desktop application is the primary interface; CLI is secondary.
- General-purpose, not limited to coding.
- Connect locally installed Claude Code, Codex CLI, Grok Build and Cursor using supported protocols/adapters.
- Connect directly to multiple model providers, including local inference, through replaceable adapters.
- Developers can build and distribute plugins that extend supported UI and runtime capabilities without editing core.
- Custom tools should be reusable across native and external agents where supported.
- Initial integrations: Jira, GitHub and GitLab; support issue retrieval and PR/MR review, including cross-service requirements checks.

## Product principles
Local-first is proposed; user controls execution, credentials and external writes. Core remains domain-neutral. Native models and external agents are separate execution modes. Prefer interoperable protocols and a stable extension API.

## Non-goals for initial release
Hosted marketplace, cloud sync, multi-agent orchestration, autonomous scheduled work, full IDE replacement, unrestricted plugins marketed as safe, universal model feature parity.

## End-to-end acceptance scenarios (incremental)
1. Install a sample extension that adds a command, view and tool, then disable it without rebuilding the app.
2. Launch a supported local coding agent, prompt it, stream events and cancel it.
3. Register a direct model provider and invoke the same tool through a native agent loop.
4. Retrieve a GitHub PR or GitLab MR, obtain Jira requirements, produce review findings and submit only after explicit approval.
5. Install an unrelated extension without domain-specific changes to core.
