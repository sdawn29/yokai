# Product requirements

## Confirmed direction
- Name: Yokai.
- Desktop application is the primary interface; CLI is secondary.
- General-purpose, not limited to coding.
- Connect locally installed Claude Code, Codex CLI, Grok Build and Cursor using supported protocols/adapters.
- Connect directly to multiple model providers, including local inference, through replaceable adapters.
- Third-party tools connect over MCP. Pull requests on GitHub and GitLab are built in, behind one [provider interface](git-providers.md).
- Custom tools should be reusable across native and external agents where supported.
- Review, comment on, approve and create pull requests on GitHub and GitLab. Issues, Jira included, come through MCP.

## Product principles
Local-first is proposed; user controls execution, credentials and external writes. Core remains domain-neutral. Native models and external agents are separate execution modes. Prefer interoperable protocols and shared MCP tools.

## Non-goals for initial release
Hosted marketplace, cloud sync, multi-agent orchestration, autonomous scheduled work, full IDE replacement, a plugin system, universal model feature parity.

## End-to-end acceptance scenarios (incremental)
1. Connect a local MCP server, approve one tool call and disable the server.
2. Launch a supported local coding agent, prompt it, stream events and cancel it.
3. Register a direct model provider and invoke the same tool through a native agent loop.
4. Connect an unrelated remote MCP server without domain-specific changes to core.
