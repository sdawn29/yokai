# System architecture

## Milestone 1

```mermaid
flowchart LR
    Components["packages/ui · UI SDK and Tailwind"] --> Web["apps/web · React and Vite"]
    Components --> Storybook["Storybook"]
    Web -->|Static build| Main["apps/desktop · Electron main"]
    Web -->|Typed client and sandboxed preload| Main
    Web -->|Axios in browser preview| Fixtures["Read-only fixtures"]
    Contract["packages/workbench-contract"] --> Web
    Contract --> Main
    Main --> Manager[Extension manager and contribution registry]
    Manager -->|Versioned RPC| Host[Utility process per active extension]
    Host -->|Public SDK context| Extension[Trusted extension module]
```

The web workbench builds independently. Electron serves its built assets through the allowlisted `yokai://workbench` protocol. The browser preview uses Axios and static fixtures. The desktop build uses a sandboxed preload with named operations. Electron validates the owning window, top-level frame, origin and document path before validating a request. Hash routing uses fragments on the same document. Electron's protocol serves the known app assets and has no HTTP listener.

The internal workbench contract owns the operation names and Zod schemas for requests, results, errors and the revisioned snapshot. Main validates requests. The web client validates incoming responses and relays cancellation through the operation's request ID. The public extension SDK remains a separate contract used by the example and third-party extensions.

## Web workbench

TanStack Router owns navigation and typed route parameters. Each section supplies its contextual left sidebar and the central page. Home supplies its own Browser and Files pane. Extensions, Tools and contributed views use the available main workspace. A future page can supply an optional utility pane through the same layout interface.

TanStack Query owns async data and mutation state. Feature key factories define cache identity. Extensions, Tools, Views and Commands share a single workbench snapshot key. Snapshot revisions prevent stale fetches from overwriting newer pushed state. Successful commands invalidate extension view queries. Zustand holds sidebar visibility, selected utility content, open extension tabs, and the local sample session state. The router identifies the active sample session.

`packages/ui` wraps UI SDK controls with the dark grayscale Tailwind theme and supplies Storybook examples. Features depend on the component library and a typed platform client. The renderer interprets declarative contribution data and never imports extension code.

## Extension runtime

The manager validates the manifest before asking for trust, exposes contributions after consent, and coalesces concurrent activation requests. Each active extension runs in an Electron utility process. The worker receives a validated versioned manifest and binds SDK handlers to the declared IDs. It validates tool inputs and results using synchronous draft-07 JSON Schema and forwards bounded SDK logs.

The supervisor uses a five-second deadline for activation and operations. Cancellation rejects the caller and sends an abort signal to the worker. Disabling withdraws contributions immediately and allows up to 750 ms for cleanup before stopping the process. Worker exits, invalid messages and timeouts retire contributions and surface failures. Enabling a failed extension permits a new lazy activation.

## Later milestones

The Home session threads, Browser view and Files view are sample content. Real agent sessions begin in Milestone 2. Live browsing and file access require separately scoped capabilities. SQLite, credentials, MCP and native inference are later additions. A separate daemon remains an extraction option.
