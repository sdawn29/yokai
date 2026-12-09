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

TanStack Query owns async data and mutation state. Feature key factories define cache identity. Extensions, Tools, Views and Commands share a single workbench snapshot key. Agent sessions have a separate snapshot key. Snapshot revisions prevent stale fetches from overwriting newer pushed state. Successful commands invalidate extension view queries. Zustand holds sidebar visibility, selected utility content, open extension tabs, sample messages and composer drafts. The router identifies the active mock or sample session.

`packages/ui` wraps UI SDK controls with the dark grayscale Tailwind theme and supplies Storybook examples. Features depend on the component library and a typed platform client. The renderer interprets declarative contribution data and never imports extension code.

## Extension runtime

The manager validates the manifest before asking for trust, exposes contributions after consent, and coalesces concurrent activation requests. Each active extension runs in an Electron utility process. The worker receives a validated versioned manifest and binds SDK handlers to the declared IDs. It validates tool inputs and results using synchronous draft-07 JSON Schema and forwards bounded SDK logs.

The supervisor uses a five-second deadline for activation and operations. Cancellation rejects the caller and sends an abort signal to the worker. Disabling withdraws contributions immediately and allows up to 750 ms for cleanup before stopping the process. Worker exits, invalid messages and timeouts retire contributions and surface failures. Enabling a failed extension permits a new lazy activation.

## Agent sessions

Electron main owns a bounded in-memory session controller. The mock adapter streams deterministic text chunks and can pause for a simulated approval. The Cursor adapter lazily launches one installed CLI process per thread using the folder selected through Electron. It negotiates ACP v1 over bounded newline-delimited JSON-RPC, opens a session without client tools, and reuses its provider session ID until the connection ends. Stop sends the ACP cancel notification. If Cursor fails to acknowledge it within two seconds, Yokai closes the connection and terminates the process. App shutdown also closes agent processes.

The controller assigns turn and approval IDs, cancels active work with an abort signal, and publishes revisioned snapshots through the existing validated Electron bridge. Navigation leaves the run active, and a renderer reload fetches the latest snapshot. Drafts live in the renderer and survive route changes. The rendered transcript shows text and approval requests. Plans, general tool activity, model selection, provider session resumption and disk persistence are outside this slice.

## Local projects

Electron main owns the project registry. It resolves directories from the native picker and stages their opaque IDs for the New project form. Saving persists the entered name, stable IDs and canonical source paths in the app profile using atomic file replacement. Version 1 records load as single-folder projects with their existing IDs and are written in version 2 on the next change. The renderer groups sessions by project ID. For Cursor it can also submit the selected folder ID. Main checks that the folder belongs to the project and revalidates its path before passing it to Cursor. Each Cursor thread has one working directory. Agent session state remains in memory.

## Later milestones

Browser and Files display fixture content. Live browsing and file access require separately scoped capabilities. SQLite, credentials, MCP and native inference are later additions. A separate daemon remains an extraction option.
