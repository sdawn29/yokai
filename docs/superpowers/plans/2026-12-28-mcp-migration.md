# Replace Yokai extensions with third-party MCP servers

Proposed implementation plan · 28 December 2026

## Outcome

Configure a server once on the machine that runs Yokai. Use its tools from a supported agent or local model in a chosen project or thread. Change agents without copying credentials. Disable the server and stop access immediately. The final build has no extension loader, extension SDK, contributed UI or bundled extensions.

Parity here covers T3 Code's **MCP tools experience** across Yokai's existing providers. Adding agents, redesigning skills, implementing a marketplace, rendering MCP Apps and supporting general MCP resources or prompts are separate projects. Do not build another plugin API.

## What changes for users

| Today | After migration |
| --- | --- |
| Extensions library, folder trust, contributed commands and views | Settings → Tools, with server setup, authentication, scopes, health and a tool list. No executable UI contributions. |
| Hello Yokai | A deterministic test MCP server in test fixtures only. |
| GitHub PR and Jira issue pages | Configure compatible third-party servers and ask in chat. Verify retrieval against fixtures. No dedicated pages or automatic transfer of tokens. |
| GitLab pane and workflows using glab | Retire the pane with extensions. An MCP server may offer MR retrieval, comments, approvals or creation. It does not reproduce inline diffs, draft generation, isolated agent review or publishing selected findings by itself. |
| Built-in Git, browser, HTML previews, project skills, terminal, agent commands | Keep independent of third-party servers. Verify with zero servers installed. |

**Proposed product decision.** Ship chat-based integrations and explicitly retire extension-only screens. If retaining the GitLab workflow is required for release, split out a first-party review feature before removing its last caller. Keep domain-specific code outside the generic gateway. Document losses and alternatives before cutover. Never replace an explicit review or publish step with an automatic tool call.

## Existing architecture and where to change it

Paths below are relative to [desktop source](../../../apps/desktop/src/) unless otherwise noted.

- [service/providers.ts](../../../apps/desktop/src/service/providers.ts) constructs global registries backed by the extension manager. Replace them with a factory bound to the owning service profile, project, trusted working directory, thread and provider session. Preserve the separate `shareTools` and `localTools` controls and exclude helper, title, summary and restricted review purposes.
- [agents/agent-mcp.ts](../../../apps/desktop/src/agents/agent-mcp.ts) already serves a per-session loopback endpoint to Claude Code, Codex and HTTP-capable ACP agents. It snapshots tool options at startup. Retain bearer, Host, Origin, active-turn and cancellation checks. Preserve dedicated browser and `show_html` dispatch.
- [agents/native-thread.ts](../../../apps/desktop/src/agents/native-thread.ts) calls the registry directly for Ollama and LM Studio. Use the same resolved catalog and execution policy without a loopback round trip.
- [agents/agent-tools.ts](../../../apps/desktop/src/agents/agent-tools.ts) currently accepts only extension tools marked side-effect-free, uses strict Ajv validation and asks once per invocation. [Limits](../../../apps/desktop/src/config/constants.ts) are 16 tools, 4 calls and 4 KiB each for schema and result. Silent filtering and index-based native names will break real catalogs. Replace these explicitly.
- [service/extensions.ts](../../../apps/desktop/src/service/extensions.ts) also owns reviews, trust, credentials and host startup. Remote pairing and machines use the extension Keychain implementation and store type. Extract shared dependencies before deletion.
- [Workbench contracts](../../../packages/workbench-contract/src/index.ts), service handlers, paired-client authorization and the renderer all carry extension data. Migrate both sides of the protocol together. Preserve the snapshot and action infrastructure used by unrelated features.

## Target call path

```text
Desktop Settings / authorized paired client
    → validated workbench actions → service settings + secret references
    → effective machine → project → thread selection
    → session catalog

Claude / Codex / capable ACP → existing Yokai MCP endpoint ┐
Ollama / LM Studio          → native tool interface        ┴→ service invocation policy
                                                             → MCP client → stdio child or HTTP server
```

Yokai becomes an MCP client upstream and remains an MCP server downstream. Keep both in the Node service. Never expose a generic request proxy, process API or secret lookup to the renderer. Use the existing Yokai endpoint for managed tools so provider permissions cannot skip Yokai's checks. Agents may also load their own configuration independently. Label these sources separately and never imply that disabling a Yokai entry blocks unmanaged access.

## Delivery sequence

Each slice includes service tests, a real user path and its own documentation changes. Keep the legacy path only during migration. Do not release two permanent integration systems. Before UI implementation, prepare the corresponding mock under `docs/mocks` for approval and follow the repository's UI SDK and Electron review rules.

### 1. Prove one local MCP tool end to end

- Introduce internal tool descriptors and an invocation interface independent of `Workbench['tools']` and `@yokai/sdk`. Adapt the current manager temporarily. Extract shared JSON types and credential storage. Keep built-ins in a reserved namespace.
- Add a profile-local server record with immutable ID, name, enabled state, transport, configuration revision and trust decision. Start with executable, argument vector, explicit environment references and working directory policy. Persist by atomic, versioned writes. Provide desktop Add, Test, Enable, Disable and Remove with a sanitized status.
- Show the exact launch details and explain that starting a command runs local code with the user's permissions, even for Test. Require local consent before starting, including on changed launch inputs. No shell interpolation, implicit package install, project-file auto-run or wholesale environment inheritance. Use existing executable discovery and folder trust.
- In the service, connect to a fixture via stdio, negotiate capabilities, enumerate tools and call one through both existing paths. Own each child for one session, drain bounded diagnostics, time out startup and calls, cancel on disconnect, and reap on shutdown. A broken server cannot block a normal chat.
- Validate arguments and ask for the exact server, tool and arguments before dispatch. Treat all third-party annotations as hints, including read-only claims. Recheck the session, tool schema, configuration revision and enabled state after approval. Never replay a call after an ambiguous failure.

**Exit test** — Add a fixture once, call it from fake Claude and fake Ollama, deny a second call, disable while approval is pending, then restart. Verify zero unauthorized invocations and no orphan process.

### 2. Remove the extension platform

- After slice 1 passes, replace extension-backed registrations with MCP only. Remove startup restoration, supervisor, worker entry, folder scanning, extension trust, broker, sandbox and helper-specific packaging. Remove review and agent-text paths only where extension-exclusive. Preserve unrelated process monitoring, Keychain namespaces, pairing and Git features.
- Remove extension operations, events, schemas, preload and remote routes, headless token action, CLI help, navigation, palette results, shortcuts, tabs, view blocks and fixtures. Audit shared UI components for other callers. Normalize saved navigation to Home, retain readable historic tool rows and reject obsolete requests clearly. Test old paired clients against the protocol version policy.
- Delete `extensions/*`, `packages/sdk`, workspace globs, build filters, SDK imports, package assets and dependencies used only by extensions. Update lockfile, CI, sample profiles, README, repository instructions and active product, architecture, agent, security, workbench, design and roadmap docs. Retire the extension guide. Keep historical plans as records.
- Upgrade without executing old manifests. Ignore `trusted-extensions.json` and `extension-folders.json`. Never delete user folders, map old trust to launch approval or copy extension secrets. Offer explicit legacy Keychain cleanup scoped to old accounts before losing their identifiers. Keep projects, threads, preferences, pairing and provider settings intact.

**Exit test** — Upgrade a seeded profile twice, launch desktop and headless service, pair a fake client and run a chat. Assert no extension code loads, no stale tabs or actions remain, no user data is erased and the packaged build has no SDK or extension worker. Hold public cutover until remote servers and migration guidance are ready.

### 3. Add remote servers and authentication

- Support Streamable HTTP with HTTPS by default and explicitly approved loopback development endpoints. Validate destination and redirects, constrain private-network access, and never forward credentials across origins. Provide a standard server JSON import preview for command or URL entries, rejecting unsupported fields visibly.
- Store static headers, environment values and OAuth credentials under separate profile/server identities in Keychain. Accept explicit variable references with missing-variable diagnostics. Keep raw values out of settings exports, snapshots, tool output diagnostics, logs and transcripts. Use a private local entry path. Make headless provisioning possible through a local control command with hidden input.
- Add Sign in, Reconnect and Sign out. Implement authorization discovery, browser authorization with PKCE and state validation, client configuration where required, refresh and revocation. Bind credentials to the approved destination. Invalidate on destination change or removal. The upstream receives its own credential only on the final hop.
- Treat server descriptions, schemas and results as untrusted. Bound enumeration, message sizes, schema complexity and execution time. Support text, structured results and MCP error results. Explain unsupported content or schema dialects per tool. Reject unsupported server-initiated requests safely.

**Exit test** — Use mock HTTP and OAuth servers for static auth, expiry, cancellation, refresh, redirect rejection and sign-out. Verify no upstream credential reaches agent configuration or renderer snapshots. Verify failure isolation with a healthy second server.

### 4. Scope tools and finish provider coverage

- Resolve machine defaults, project additions or replacements, then thread toggles. Key by stable IDs, show inherited values and allow reset. Never let a replacement inherit a different server's secrets or consent. Re-resolve on provider switch, resume, worktree change and move to another machine. Never transfer credentials with a thread.
- Add project selection in Settings and thread controls in the composer. Show server source, effective state, tool count, authentication and actionable errors. Disable and removal revoke immediately, cancel pending calls and close clients. Explain when additions need a session restart. Never restart a running turn silently.
- Verify Claude SDK, Codex App Server, Cursor and Grok ACP separately. For ACP without HTTP support, negotiate a service-owned stdio relay only if needed and supported. Otherwise show unavailable. Never pass raw upstream launch config to bypass policy. Preserve native model opt-in and provider-specific limits.
- Paired devices initially see sanitized status and can use already authorized tools under existing turn permissions. Add management only through explicit service authorization, with host confirmation for executable changes and private secrets entered on the owning machine.

**Exit test** — Two projects with identically named tools cannot cross-call. Switching providers, revoking during execution, restoring a conversation and moving a thread cannot resurrect access. Check built-ins with sharing disabled.

### 5. Match discovery and setup conveniences

- Offer read-only discovery for supported Claude, Codex, Cursor and Grok configuration formats after checking each current format. Reuse project trust scan knowledge. Bound reads and parse data only. Import on explicit selection, preserve variable references, discard literal secrets and require fresh sign-in. Never edit agent files.
- Show duplicate sources and warn when the agent may expose its own copy. Offer provider-native suppression only where officially supported. Add agent-assisted setup as a proposal opening the same review form. No agent-directed activation or credential entry in chat.
- Provide a documented, versioned configuration import/export and safe reload path. Invalid edits retain the last valid configuration with a clear error. Changed launch targets require renewed approval.

**Exit test** — Import synthetic configs containing duplicates, malformed entries and fake credentials. Nothing runs on discovery. No source file changes and no secret appears in a preview or export.

### 6. Handle large catalogs and lazy startup

- Generate stable, provider-safe names from server ID and upstream tool name. Show readable names in approvals and activity. Reject collisions with built-ins. Replace silent truncation with visible diagnostics and bounded search plus exact invocation for constrained providers. Apply the same authorization to indirect calls.
- Cache validated metadata only, partitioned by machine, project, working directory, server revision and credential generation. Start a fresh process on first use per session when safe. Support eager startup, paginated discovery, list-change invalidation, bounded refresh and crash recovery. Revalidate the actual tool before calling it.
- Measure cold and warm start, memory and prompt size. Start with T3's 15-minute refresh and four-hour hard expiry as candidates. Set final budgets using fixtures and provider limits. Never cache approval or tool output as catalog data.

**Exit test** — A 100-tool, paginated fixture with duplicate names across servers can invoke the last tool through both paths. Changed schemas invalidate pending approvals. A warm session avoids unnecessary launches and never retries a write on crash.

## Release checks

- Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm test:desktop` against a clean build. Include packaged desktop startup and headless upgrade checks. Run shared UI tests when those components change. Review desktop narrow layouts, keyboard focus, empty and failure states in Electron.
- Use fixture agents, mock OAuth, fake Keychain and synthetic connector responses only. Exercise GitHub PR retrieval, Jira issue lookup and GitLab MR listing with realistic payload sizes. Confirm denied writes never reach the fixture. Do not install real servers, read real secrets or post changes.
- Ship a migration guide and explicit gap list. Gate release on slices 1–4 and the extension removal audit. Track discovery, agent-assisted setup, paired management and lazy startup individually until verified. Do not claim full parity on the first release.

## References and assumptions

- T3 Code at [114a069](https://github.com/pingdotgg/t3code/blob/114a06927db028c447a05ab7d07a4676afd8637e/docs/user/tools.md) documents settings, provider differences, authentication and startup. Compare its [resolver](https://github.com/pingdotgg/t3code/blob/114a06927db028c447a05ab7d07a4676afd8637e/apps/server/src/mcp/resolveAgentTools.ts) and [gateway](https://github.com/pingdotgg/t3code/blob/114a06927db028c447a05ab7d07a4676afd8637e/apps/server/src/mcp/McpGateway.ts).
- Yokai pins `@modelcontextprotocol/sdk` 1.32.2. Verify the installed client and provider APIs against official documentation before implementation. Record negotiated protocol versions and test compatibility independently of the existing server endpoint. See MCP [transports](https://modelcontextprotocol.io/specification/latest/basic/transports), [tools](https://modelcontextprotocol.io/specification/latest/server/tools) and [authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization).
