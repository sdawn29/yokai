# Claude on the Agent SDK

Status: draft for review. Nothing is built.

## Intent

Claude should be a native provider in Yokai, as Codex is, without ACP in between. The person wants the same shape as T3 Code: Yokai's adapter drives the installed `claude` through Anthropic's Agent SDK.

## Goals

- Claude threads run through `@anthropic-ai/claude-agent-sdk`. No ACP code path remains for Claude.
- Claude keeps everything it does today.
- Claude gains what the Codex adapter has: fork from a reply, steering a running turn, and background work that can be watched and stopped.
- Threads saved through the ACP bridge can still be resumed.

## Non-goals

- Moving Cursor off ACP, or changing the Codex adapter.
- A sign-in screen. The person signs in with `claude` themselves, as today.
- T3 Code features Yokai lacks: accounts per instance, browser or device tools, custom model routes.

## Anti-goals

- Reading, storing or passing on Claude credentials.
- Offering `bypassPermissions`.
- Depending on the CLI's undocumented control messages directly.
- A renderer contract that knows about SDK types.

## Approaches

| | For | Against |
|---|---|---|
| **A. Agent SDK (chosen)** | Documented calls for each feature above. Anthropic maintains the protocol. | A new dependency and its types to map. |
| B. Yokai speaks the CLI's stream-json protocol | No dependency. Closest to `codex-adapter.ts`. | No published schema was found for the approval and control messages. A CLI update could break them. |

A was picked.

## Design

### Shape

```
sessions.ts → AgentThread (unchanged interface)
                └ claude-adapter.ts → query() → installed claude
                  claude-events.ts  (SDK messages → TurnContext calls)
```

One streaming-input `query()` per Yokai thread, alive between turns. Steering, mid-session model changes and background tasks all need it. `close()` ends the query and its process.

The SDK is ESM and the desktop build is CommonJS, so it is loaded with a dynamic `import()`, as the ACP SDK is today. The adapter takes `query` and the session functions as parameters, so tests can pass fakes.

### Launch

- `pathToClaudeCodeExecutable` is the installed `claude`, `~/.local/bin/claude` by default.
- `env` is `agentEnvironment()` plus `USER`, so the Keychain login is found.
- `cwd` is the first project root, `additionalDirectories` the rest.
- `systemPrompt` is the `claude_code` preset.
- `settingSources` is `user`, `project`, `local`, which the bridge uses today, so CLAUDE.md, permission rules and the person's MCP servers still apply.

### Behavior to keep

| Today through ACP | With the SDK |
|---|---|
| Reply and reasoning text | `includePartialMessages` stream events |
| Tool calls, paths, commands, diffs | Built from tool use and tool result blocks. Diffs come from Edit and Write inputs and results |
| Plan steps | The to-do or task tool calls |
| Approvals, including plan approval | `canUseTool`; `ExitPlanMode` uses the `plan` kind |
| Questions | `AskUserQuestion` through `canUseTool`; MCP forms through `onElicitation` |
| Model, effort, permission mode | `setModel`, `applyFlagSettings`, `setPermissionMode`, each reflected back to the thread |
| Model and command lists before a turn | A query whose prompt never yields, then `initializationResult()`. No prompt reaches the API |
| Context and cost meter | `getContextUsage({ detail: 'summary' })` and `total_cost_usd`, which is an estimate |
| Image and text attachments | Content blocks in the user message |
| Yokai's extension tools | The existing loopback MCP server, passed as an HTTP entry in `mcpServers` |
| Stop | `interrupt()`, then close after the current grace period |
| Titles and summaries | A separate query with no tools and `persistSession: false` |
| Deadlines, size limits, error codes | Same limits and `YokaiError` codes. Time spent waiting on the person still does not count. Context overflow still raises `ContextWindowError` |

An approval too large to show in full is still denied with a notice.

Yokai's own tools go in `allowedTools`, because the tool registry already asks for approval on each call. Without that, the person would be asked twice.

Output that Claude starts on its own between turns, such as a reply to a finished background task, is left out of the transcript, as it is today. The work list still updates.

### New behavior

- **Fork:** `forkSession(sessionId, { upToMessageId })`. The adapter records each turn's last assistant message ID with `recordTurnId`. For older threads it recovers IDs from `getSessionMessages()` only where the match is certain; other replies cannot be forked. `sessions.ts` stops checking for `codex` and asks whether the thread can fork.
- **Steering:** `streamInput` with a user message. See the first check below.
- **Background work:** task messages feed `watchWork`; `stopTask` feeds `stopWork`.

### Saved threads

The bridge passes its ACP session ID to the SDK as the Claude session ID, so a saved ID should work with `resume`. No history migration is planned.

### Setup and settings

- Remove the `claudeAcp` install step and the bridge's version pin. The `claudeCli` step becomes the requirement for Claude, keeping its copyable install command.
- The executable setting points at `claude`. `YOKAI_CLAUDE` replaces `YOKAI_CLAUDE_ACP`.
- A saved custom path to the bridge is dropped, and the default is used.
- Update the README, the provider docs, DECISIONS and SECURITY.

### Dependencies

Pin `@anthropic-ai/claude-agent-sdk` (0.3.346 on npm on December 14, 2026) and its `@anthropic-ai/sdk` peer. The other peers, `zod` and the MCP SDK, are already present. Skip the SDK's bundled per-platform binaries with pnpm's `ignoredOptionalDependencies`, since Yokai runs the installed `claude`.

## Check first

A throwaway script, against a signed-in `claude`, before the adapter is written:

1. Can a message join a running turn without interrupting it? If not, ship without steering and say so.
2. Does a session made by the bridge resume by ID?
3. What do task messages carry, and is it enough to list running work?
4. Does command output arrive while the command runs? The bridge's live output may not have an equivalent.

A failure in 2 or 4 changes what gets built, so it goes back to the person.

## Order of work

1. Commit the current uncommitted work (Codex forking), since it edits the same files.
2. Run the checks above.
3. New adapter: text turns, approvals, stop.
4. The rest of "Behavior to keep".
5. Resume, fork, steering, background work.
6. Switch `claude` to the new adapter, remove Claude from `acp-thread.ts`, update setup and docs.

The ACP path stays in use until step 6. There is no user-facing toggle.

## Testing

- Core tests drive the adapter with a fake `query`. No test runs `claude` or reads a credential.
- The Electron desktop test loses its Claude fixture, because faking the CLI would mean copying its private protocol. A manual signed-in smoke test covers that path.
- Lint, typecheck and tests pass before the switch.

## Open risk

Anthropic's [legal page](https://code.claude.com/docs/en/legal-and-compliance) says third-party apps may not offer claude.ai login or route requests through subscription plans for users, and separately allows a person to sign in to the unmodified Claude Code themselves. It does not clearly say which covers an app driving the installed CLI through the SDK. This does not block local use. Settle it with Anthropic before distributing Yokai.

## Left to the builder

How events split between files, the shape of the fakes, and how models and commands are cached.

## Findings

Run on December 14, 2026 with `@anthropic-ai/claude-agent-sdk` 0.3.346 and Claude Code 2.1.332, using the `haiku` model in a temporary folder.

1. **Steering works.** A message pushed into the streaming prompt while a tool ran joined the turn: one `result`, the reply followed it, and the tool finished uninterrupted. This held with no `priority` and with `'next'`.
2. **Bridge sessions resume.** A session made by `claude-agent-acp` resumed with `resume`, kept the same ID and recalled what it was told.
3. **Running work can be listed and stopped.** `system/background_tasks_changed` carries the full live set, `task_started`, `task_progress`, `task_updated` and `task_notification` describe each task, and `stopTask` ends shells and subagents. A subagent's own shell carries `parent_task_id`. A long foreground command also sends `task_started`, so only tasks with `is_backgrounded: true`, or listed in `background_tasks_changed`, count as background work.
4. **No live command output.** Nothing carried the output of a running command before its tool result. This is not a change for Yokai: the bridge sends live terminal output only to a client that declares `_meta.terminal_output`, and Yokai's Claude connection does not. Read from the bridge's 0.116.0 source.
5. **The default permission mode applies.** With `permissionMode` omitted, `init` reported the `plan` set as `defaultMode` in project settings. The CLI also advertised the `interrupt_receipt_v1` capability.
