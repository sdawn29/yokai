# System architecture

Proposed stack: Electron, React, TypeScript, Vite, pnpm workspaces, SQLite, JSON-RPC. Effect is optional and not required for milestone 1. Use a modular monolith with process boundaries before introducing many packages.

```mermaid
flowchart TD
  UI[Desktop workbench] -->|Typed preload IPC| Main[Electron main / core services]
  Main --> Host[Extension host processes]
  Main --> Runtime[Agent runtime]
  Runtime --> Native[Native agent loop / model adapters]
  Runtime --> External[External agent adapters / ACP]
  Native --> Tools[Tool registry and policy broker]
  External --> MCP[MCP server]
  MCP --> Tools
  Host -->|Versioned RPC| Tools
  Main --> Store[SQLite and credential service]
```

Core owns extension lifecycle, command/view/tool registries, session records, policy decisions and normalized events. Agent adapters own transport and provider-specific state. Extensions contribute domain behavior. UI consumes normalized state rather than provider-specific payloads.

Start with apps/desktop and packages/{protocol,sdk,core,extension-host}, plus extensions/example. Add agent, model, MCP and storage modules when needed. A persistent daemon is a later extraction; keep desktop-independent core APIs to enable it. Do not introduce an exposed local HTTP server by default.

Use opaque IDs, versioned messages, explicit error codes, AbortSignal, resource disposal and bounded buffers. Persist session event history eventually, with sequence numbers and provider session IDs; replay is read-only, not re-execution. Use a credential broker and OS-backed storage, not plaintext database secrets.
