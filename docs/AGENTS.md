# Agent and model integrations

Two execution modes: native (Yokai owns loop/context/tools) and external (agent owns its loop). Define AgentProvider and AgentSession contracts for detection, capability negotiation, creation/resumption, prompt streaming, cancel, permission responses and close. Optional features include model switching, usage, session resume and structured output. Expose unsupported features explicitly.

Normalize text deltas, tool calls/results, plans, approval requests, completion, errors and usage where available. Retain provider-specific metadata separately. Never fabricate unavailable events. Store external session IDs; switching agents creates a new session with a structured handoff rather than transferring hidden state.

ACP is preferred for external agents; use provider-specific adapters when necessary. Verify current adapter installation, executable flags and auth paths using official docs for Claude Code, Codex CLI and Cursor agent CLI. Launch controlled child processes using argument arrays, keep stdout protocol separate from stderr logs, negotiate capabilities and handle process death. Do not assume desktop Cursor implies agent CLI installation. Existing arbitrary terminal sessions need not be attachable. Use supported login mechanisms, not credential extraction.

Native inference: thin provider interface over a suitable SDK (Vercel AI SDK proposed). Implement a bounded agent loop: build context, stream model, validate tool call, authorize, execute, append results, repeat. Handle cancellation, timeouts, context limits and stop reasons. Model support is capability-dependent.

Tools: one registry with direct function invocation for native agents and an MCP server for external agents. Use official MCP SDK; register per-session scoped tools where supported. Also allow MCP client integrations later. Tool visibility is not authorization; enforce permission at execution.
