# System architecture

## Milestone 1

```mermaid
flowchart LR
    UI[React workbench] -->|Typed preload bridge| Main[Electron main]
    Main --> Manager[Extension manager and contribution registry]
    Manager -->|Versioned RPC| Host[Utility process per active extension]
    Host -->|Public SDK context| Extension[Trusted extension module]
```

The pnpm workspace has three packages. `apps/desktop` owns the Electron entry point, workbench, internal protocol and extension runtime. Core lifecycle code depends on a small transport interface so it can be exercised with Node child processes. `packages/sdk` exports the public v1 extension contracts. `extensions/example` depends on that SDK and uses the same discovery and runtime path as a third-party folder.

Electron serves built Vite assets from the allowlisted `yokai://workbench` origin. A sandboxed preload exposes named, typed operations. Main checks the owning window, top-level frame, exact origin and URL, then validates request data. Main pushes revisioned workbench snapshots. The renderer only interprets declarative view blocks and never loads extension modules.

The extension manager validates the manifest before asking for trust, exposes its contributions after consent, and coalesces concurrent activation requests. Each active extension runs in an Electron utility process. The worker receives the versioned manifest and entry through validated request/response messages. It binds SDK handlers to declared IDs and validates tool inputs and results with draft-07 JSON Schema. SDK logging is forwarded as bounded text. The transport carries requests, results, errors, cancellation and logs. The public SDK exposes handlers and disposables without exposing those messages.

The supervisor uses a five-second deadline for activation and operations. A cancelled invocation rejects immediately and sends an abort signal to the worker. Its deadline remains in force until the worker responds. Disabling withdraws contributions immediately, allows up to 750 ms for deactivation and disposal, then stops the process. A worker exit, invalid RPC response or timeout retires its contributions and surfaces a failure. Enabling a failed extension allows a new lazy activation.

## Later milestones

Core is intended to own agent sessions, policy decisions and normalized events. Adapters own provider transport and provider-specific state. SQLite, a credential broker, an MCP bridge, native inference and external-agent adapters are later additions. A separate daemon remains an extraction option. Milestone 1 serves desktop assets through Electron's custom protocol and requires no local HTTP listener.
