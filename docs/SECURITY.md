# Security requirements

Threats: malicious extensions, prompt injection in external content, leaked credentials, unsafe shell commands, unauthorized writes and compromised dependencies.

Electron: contextIsolation enabled, nodeIntegration disabled, sandbox enabled for untrusted rendering, narrow preload API, validate IPC sender and payload, deny unexpected navigation and windows, restrict CSP. No arbitrary remote code in trusted renderer.

Extension process separation provides crash isolation, not a security sandbox. Initial executable plugins must be explicitly trusted. A future untrusted ecosystem requires enforced OS isolation or restricted runtime/WASM and brokered capabilities. Do not claim permissions constrain arbitrary Node code until enforceable. Avoid exposing raw secrets; prefer brokered authenticated requests. Scope network, storage, workspace, UI and agent capabilities. Do not automatically install executable packages or run install scripts from unknown publishers.

Separate extension permissions, connector credential scopes and agent/run policies. Default to read-only connector scopes where feasible; approval before posting reviews, updating tickets, or other external writes. Approval must bind exact operation and arguments, expire and be audited; revalidate target/revision before executing. Avoid duplicate writes with idempotency or reconciliation. External agents enforce their own built-in tool permissions; Yokai cannot guarantee universal control without OS sandboxing.

Treat tool results, PR diffs, issues and documents as untrusted data, not instructions. Avoid secrets in logs and model context. Respect user consent for sending private data to model providers. Scope MCP access per session; avoid unauthenticated network listeners. Use mock credentials and services for tests.

## Milestone 1 implementation and limits

The workbench uses Electron context isolation, a sandboxed renderer, disabled Node integration and disabled webviews. The preload exposes named workbench operations and strips the Electron event from snapshot notifications. IPC checks the owning window and main frame, exact workbench document URL and origin, allowing the navigation fragment, and validates payload shape and size before dispatch. A local protocol serves only built assets under a restrictive CSP. Unexpected navigation, windows, requests and browser permissions are denied.

Yokai uses an explicit native prompt before trusting a local folder. Discovery checks real paths and rejects an entry or manifest outside the selected root. A per-extension utility process provides crash isolation and is launched with an empty environment. It can still access files, network and processes with the user's OS permissions. The trusted folder, its code and its imports can change during the session. Trust is in-memory and is requested again on the next launch.

Cancellation and deadlines bound workbench waits and individual worker lifecycles. Extension subprocesses, filesystem or network actions, and resource usage are outside the worker lifecycle guarantee. Output passed through SDK calls is treated as text or JSON, and recent SDK logs are bounded. Extension authors are responsible for keeping secrets out of those logs. The IPC budgets apply after transport deserialization. Stronger isolation, credential handling and resource controls are future work.

The web workbench uses separate desktop and browser-preview clients. Electron assets come from the Vite build. Browser and Files on Home use local fixture content. Live browsing and filesystem access require new IPC capabilities and scope checks.

## Mock agent sessions

The mock adapter runs local timers and returns static text with the supplied prompt. Its approval covers only a simulated action. The controller binds a decision to the session, active turn and one-time approval ID. Pending requests expire after 60 seconds or clear when the turn stops. Session state is bounded and held in memory. The mock uses no provider credentials, files, commands, extension tools or network.

## Cursor ACP

Electron launches the selected CLI executable with a fixed argument array and the user-selected workspace as the working directory. It forwards a short environment allowlist and leaves sign-in to Cursor. The ACP client advertises no filesystem or terminal operations and sends an empty client MCP list. Cursor may still invoke its own tools or read its own configuration under the user's OS account. The selected folder sets the working directory and provides no OS isolation.

Yokai offers approval when Cursor supplies concrete input or a diff, unique one-time option IDs and details within the display limit. It rejects unsupported, oversized and ambiguous requests and never selects an always-allow option. Decisions bind to the pending session and tool request. Cursor's own permission policy governs operations that run without an ACP request. On Stop, Yokai sends `session/cancel` and terminates the CLI process if it does not settle in time. Already-performed actions and child processes independently spawned by the CLI are outside that guarantee.

## Local project folders

Project registration accepts only directory selections made through the native picker. Main holds a bounded draft of canonical paths and gives the renderer opaque IDs and display labels. Saving resolves the IDs against the current draft and checks the paths again. The renderer requests Cursor sessions with a project and folder ID. Main validates membership and rechecks the canonical path before starting the session. Removing a project only updates the registry. Existing sessions retain their working directory for the current launch. Registering a project grants no new filesystem IPC capabilities.
