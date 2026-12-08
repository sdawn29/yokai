# Security requirements

Threats: malicious extensions, prompt injection in external content, leaked credentials, unsafe shell commands, unauthorized writes and compromised dependencies.

Electron: contextIsolation enabled, nodeIntegration disabled, sandbox enabled for untrusted rendering, narrow preload API, validate IPC sender and payload, deny unexpected navigation and windows, restrict CSP. No arbitrary remote code in trusted renderer.

Extension process separation provides crash isolation, not a security sandbox. Initial executable plugins must be explicitly trusted. A future untrusted ecosystem requires enforced OS isolation or restricted runtime/WASM and brokered capabilities. Do not claim permissions constrain arbitrary Node code until enforceable. Avoid exposing raw secrets; prefer brokered authenticated requests. Scope network, storage, workspace, UI and agent capabilities. Do not automatically install executable packages or run install scripts from unknown publishers.

Separate extension permissions, connector credential scopes and agent/run policies. Default to read-only connector scopes where feasible; approval before posting reviews, updating tickets, or other external writes. Approval must bind exact operation and arguments, expire and be audited; revalidate target/revision before executing. Avoid duplicate writes with idempotency or reconciliation. External agents enforce their own built-in tool permissions; Yokai cannot guarantee universal control without OS sandboxing.

Treat tool results, PR diffs, issues and documents as untrusted data, not instructions. Avoid secrets in logs and model context. Respect user consent for sending private data to model providers. Scope MCP access per session; avoid unauthenticated network listeners. Use mock credentials and services for tests.
