# Claude on the Agent SDK Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run Claude threads through `@anthropic-ai/claude-agent-sdk` against the installed `claude`, at least matching today's behavior and adding fork, steering and background work.

**Architecture:** A new `AgentThread` adapter holds one streaming-input `query()` per thread and translates SDK messages into `TurnContext` calls. It is built beside the ACP path and takes over in the last task. Cursor stays on `acp-thread.ts`.

**Tech Stack:** TypeScript (strict, CommonJS output), Electron main process, `@anthropic-ai/claude-agent-sdk` 0.3.346, `node:test`, pnpm 12.

**Spec:** [docs/superpowers/specs/2026-12-14-claude-agent-sdk-design.md](../specs/2026-12-14-claude-agent-sdk-design.md)

## Global Constraints

- Work on the checked-out branch. Commit or push only when the person asks; where a task ends, verify and stop there instead of committing.
- Task 2 onward starts only once the pending Codex fork work is committed by or for the person. It edits `sessions.ts` and `adapter.ts`. Task 1 does not touch those files.
- Never read, store or pass on Claude credentials. No sign-in screen.
- Never set `allowDangerouslySkipPermissions`. `bypassPermissions` shows only while it is already current.
- No automated test runs `claude`, reaches the network or reads a secret.
- The renderer contract never carries SDK types. Reuse the limits in `agentActivityLimits`, `agentLimits` and `acpLimits` (`setupMs` 15000, `promptMs` 180000, `cancelGraceMs` 2000).
- SDK types: `import type … from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' }`; runtime: dynamic `import()`.
- SDK names below come from the docs. Where the installed package's types differ, the types win; say so in the report.

## Review Focus

1. Stop while an approval card or a long command is open: the turn ends `stopped`, the card closes denied, and the next message works (Tasks 2, 3).
2. `claude` exits, or is signed out: the turn fails with a plain message and never hangs (Task 2).
3. Subagent text and reasoning (`parent_tool_use_id` set): never mixed into the main reply (Tasks 2, 8).
4. The person's settings set a default permission mode or allow rules: the thread shows the mode actually in force (Task 5).
5. Oversized or odd tool input (over 64 KiB, paths with NUL, very long names): bounded, and the snapshot still passes `agentSnapshotSchema` (Task 4).

## Files

| File (under `apps/desktop/`) | Holds |
|---|---|
| `src/agents/claude-sdk.ts` | `ClaudeSdk` type, loader, launch options |
| `src/agents/claude-sdk-adapter.ts` | Thread lifecycle; renamed to `claude-adapter.ts` in Task 9 |
| `src/agents/claude-events.ts` | SDK messages to text, reasoning, tools, plan |
| `src/agents/claude-permissions.ts` | `canUseTool`, plan approval, questions, forms |
| `src/agents/claude-models.ts` | Models, effort, modes, commands, catalog |
| `src/agents/claude-work.ts` | Background work |
| `test/claude.test.ts`, `test/fixtures/claude-sdk.ts` | Tests and the fake SDK |

---

### Task 1: Dependency and the throwaway checks

This task needs the person's go-ahead: it downloads packages and uses their signed-in Claude.

**Files:** Modify `apps/desktop/package.json`, `pnpm-workspace.yaml`, the lockfile. Create `apps/desktop/scripts/probe-claude-sdk.mjs` (delete at the end of the task).

- [ ] **Step 1:** Add `@anthropic-ai/claude-agent-sdk@0.3.346` (exact) and its peer `@anthropic-ai/sdk` (`>=0.93.0`, exact current version) to `@yokai/desktop`. In `pnpm-workspace.yaml`, list the eight `@anthropic-ai/claude-agent-sdk-{darwin,linux,win32}-*` packages under `ignoredOptionalDependencies`.
- [ ] **Step 2:** Run `pnpm install`, then `ls node_modules/.pnpm | grep claude-agent-sdk`. Expected: the SDK only, no platform package.
- [ ] **Step 3:** Write the script to run in an empty temporary folder with `pathToClaudeCodeExecutable` at `~/.local/bin/claude`, printing message types and field names, never message bodies or environment values. It answers:
  1. Does a `streamInput` message sent during a tool-using turn join it, with one `result`, without cutting off the running tool? Try the default priority and `'next'`.
  2. Does a session created with `claude-agent-acp` resume with `resume: <ACP session ID>`, recalling a word given to it?
  3. What do the task messages carry for a background shell and a subagent, and does `stopTask` end each?
  4. During `for i in 1 2 3; do echo $i; sleep 2; done`, does any message carry output before the tool result?
  5. With `permissionMode` omitted, does the `system`/`init` message report the settings' `defaultMode`?
- [ ] **Step 4:** Run it, record the five answers under a "Findings" heading at the end of the spec, and delete the script.
- [ ] **Step 5: Gate.** (Result: 1, 2, 3 and 5 yes. 4 no, which matches what the bridge gives Yokai today. See the spec's Findings.) Stop and report if 2 or 4 is "no": both change what gets built. If 1 is "no", drop Task 7. If 3 cannot list running work, drop Task 8 and tell the person.

### Task 2: Text turns, stop, errors

**Files:** Create `claude-sdk.ts`, `claude-sdk-adapter.ts`, `claude-events.ts`, `test/claude.test.ts`, `test/fixtures/claude-sdk.ts`. Modify `package.json` (add `dist/compiled/test/claude.test.js` to `test`).

**Interfaces — Produces:**

```ts
export interface ClaudeSdk { query: …; forkSession: …; getSessionMessages: … }   // typeof the SDK's exports
export type LoadClaudeSdk = () => Promise<ClaudeSdk>;
export function claudeOptions(input: { executable: string; workspace: string; additionalDirectories: string[] }): Options;
export function claudeAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry,
  initialSettings?: AgentModelSettings, ephemeral?: boolean, load?: LoadClaudeSdk, promptMs?: number): AgentThread;
export function claudeEvents(context: TurnContext): { message(message: SDKMessage): void };
// fixture
export function fakeClaudeSdk(): { load: LoadClaudeSdk; queries: Array<{ options: Options;
  prompts: SDKUserMessage[]; calls: string[]; emit(message: object): void; end(error?: Error): void }> };
```

- [ ] **Step 1:** Write the failing tests:
  - `launch options point at the installed claude and load the person's settings`: `pathToClaudeCodeExecutable` is the executable; `cwd`, `additionalDirectories` match; `systemPrompt` deep-equals `{ type: 'preset', preset: 'claude_code' }`; `settingSources` deep-equals `['user','project','local']`; `includePartialMessages` is true; `env.USER === userInfo().username`; `env` has no key outside `acpLimits.environment` and `USER`.
  - `two turns share one query and stream text and reasoning`: text deltas reach `emitText`, thinking deltas `emitThought`; `queries.length === 1`; `resumableSession()` is the `init` message's `session_id`.
  - `subagent stream events stay out of the reply`: a delta with `parent_tool_use_id: 'x'` emits nothing.
  - `stop interrupts, then closes after the grace period`: `calls` includes `interrupt`; the run rejects with code `CANCELLED`; a following turn succeeds.
  - `a dead process fails the turn`: `end(new Error('exit'))` rejects with `HOST_EXITED`.
  - `signed out is reported as such`: an `authentication_failed` assistant error rejects with `FORBIDDEN`, "Sign in with the Claude Code CLI before starting a new thread."
  - `context overflow`: an error result matching `reportsContextOverflow` rejects with `ContextWindowError`.
  - `a silent turn times out`: `promptMs: 50` rejects with `TIMEOUT`.
- [ ] **Step 2:** `pnpm --filter @yokai/desktop build` then `node --test apps/desktop/dist/compiled/test/claude.test.js`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Implement. The prompt is an async queue the adapter pushes `SDKUserMessage`s into; one loop reads the query for the thread's lifetime and settles the active turn on `result`. Error text matches `acp-thread.ts`, with `Claude Code` as the name.
- [ ] **Step 4:** Rerun. Expected: PASS.

### Task 3: Approvals, questions, Yokai tools

**Files:** Create `claude-permissions.ts`. Modify the adapter, `approval-details.ts` (export the newline-unescape helper), `claude.test.ts`.

**Interfaces — Produces:** `claudePermissions(turn: () => TurnContext | undefined): { canUseTool: CanUseTool; onElicitation: … }`. Consumes `startAgentMcp` as it is; convert its `configuration` to `{ yokai: { type: 'http', url, headers: { Authorization } } }` and set `allowedTools: ['mcp__yokai']`.

- [ ] **Step 1:** Failing tests:
  - approve returns `{ behavior: 'allow', updatedInput: input }`; deny, no active turn or an aborted turn returns `behavior: 'deny'`.
  - `ExitPlanMode` calls `requestApproval` with `details === input.plan` and kind `'plan'`.
  - details over `agentLimits.agentApprovalDetails` are denied without a card, with a notice.
  - `AskUserQuestion` reaches `requestAnswers` with options, `multiple` and an "Other" field; answers return in `updatedInput.answers` keyed by question text, several picks joined with `', '`. Skipped or cancelled denies.
  - an MCP form goes through `questionsFromForm` / `formContent`; an unshowable one is declined with a notice.
  - Stop with a card open: the approval signal aborts and the callback resolves `deny`.
  - time waiting on a card does not count against `promptMs`.
  - with a tool registry, `mcpServers.yokai` and `allowedTools` are set.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Confirm the `AskUserQuestion` input and answer shape on the SDK's user-input page. `questionsFromForm` takes an ACP type today; widen its parameter to `{ message: string; requestedSchema?: unknown }`.
- [ ] **Step 4:** Run; expect PASS.

### Task 4: Tool activity and plan

**Files:** Modify `claude-events.ts`, `claude.test.ts`.

- [ ] **Step 1:** Failing tests:
  - `Bash` tool use then result: `kind: 'execute'`, `command`, `terminalOutput`, status `in_progress` then `completed` (`failed` when `is_error`).
  - `Read`: `kind: 'read'`, `paths: [{ path: file_path }]`.
  - `Edit` and `Write`: `kind: 'edit'`, `diffs` with `before`/`after` from the input, `before: null` for a new file, cut at `agentActivityLimits.toolDetails` with `truncated: true`.
  - `TodoWrite`, and the newer task tools, become `emitPlan`, at most `planSteps`.
  - 200 KiB input, a NUL in a path and a 1000-character tool name yield a turn that parses with `agentSnapshotSchema` through `AgentSessions`.
  - subagent tool calls are not emitted on the main turn.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Move `outputTail` from `acp-thread.ts` to `adapter.ts` and reuse it. If finding 4 showed a live output message, feed it to `terminalOutput` and test that.
- [ ] **Step 4:** Run; expect PASS.

### Task 5: Models, modes, commands, usage, attachments, titles

**Files:** Create `claude-models.ts`. Modify the adapter, `claude.test.ts`.

**Interfaces — Produces:** `claudeCatalog(load, executable, workspace, additionalRoots, signal, modelId?)`, returning the `listAgentModels` result shape (`AgentModels` plus `modelEfforts`), and `AgentThread.setModel`, `watchCommands`, `discoverCommands`, `watchUsage`.

- [ ] **Step 1:** Failing tests:
  - the catalog comes from `initializationResult()` of a query whose prompt yields nothing: `prompts.length === 0`, and the query is closed.
  - modes are `default` "Manual", `acceptEdits` "Accept edits", `plan` "Plan", plus `auto` "Auto" only when the model supports it. `bypassPermissions` "Bypass permissions" appears only while current.
  - `setModel` calls `setModel`, `applyFlagSettings({ effortLevel })` and `setPermissionMode`, then publishes the new choices; an unknown ID rejects with `INVALID_INPUT`.
  - a mode reported by a `system` message is published (plan approval changes it).
  - `permissionMode` is unset unless chosen, so the settings default applies and is shown.
  - commands drop a leading `/` and follow the limits in `agentCommandLimits`; they update on change.
  - after each result, `watchUsage` gets `{ used: totalTokens, size: maxTokens, cost: { amount: total_cost_usd, currency: 'USD' } }` from `getContextUsage({ detail: 'summary' })`.
  - an image becomes a base64 `image` block, a text file a text block `Attached file <name>:\n\n<text>`.
  - `ephemeral: true` sets `tools: []`, `persistSession: false` and no MCP servers.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Move `agentCommands` from `acp-thread.ts` to `adapter.ts` and reuse it.
- [ ] **Step 4:** Run; expect PASS.

### Task 6: Resume and fork

**Files:** Modify the adapter, `src/agents/sessions.ts` (`fork`, and where `turnIds` is saved after a turn), `apps/web/src/features/sessions/components/agent-conversation.tsx` (`canFork`), `claude.test.ts`, `test/core.test.ts`.

**Interfaces — Produces:** `resume(sessionId)`, `fork(sessionId, lastTurnId)`, `recoverForkPoints(turns)`; `recordTurnId` receives the turn's last main-thread assistant `uuid`.

- [ ] **Step 1:** Failing tests:
  - `resume` sets `options.resume`; a missing session rejects with `NOT_FOUND`.
  - `fork` calls `forkSession(id, { upToMessageId: lastTurnId, dir: workspace })` and resumes the new ID, which differs from the source.
  - `recoverForkPoints` maps a turn only when prompt and reply text both match one transcript exchange, with no attachments, steers or truncation; otherwise `{}`.
  - in `AgentSessions`, a Claude thread with `forkableTurnIds` forks, and the fork is a `claude` thread. A provider whose thread has no `fork` still gets `FORBIDDEN` "This provider cannot fork a conversation."
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Replace each `'codex'` check in `fork` and in the `turnIds` line with `source.provider` / `thread.fork`; the Codex error text "Codex did not create a separate thread." takes the provider's name. In the web, `canFork` uses the session provider's availability for `codex` and `claude`.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS, Codex fork tests included.

### Task 7: Steering (skip if finding 1 is "no")

**Files:** Modify the adapter, `claude.test.ts`.

- [ ] **Step 1:** Failing test `a steer joins the running turn`: `enableSteering` is called once per turn; steering pushes a message with the priority finding 1 chose, the turn settles once, and `interrupt` is not called. After the turn ends it rejects with `CANCELLED` "This turn has ended."
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement with the method finding 1 proved.
- [ ] **Step 4:** Run; expect PASS.

### Task 8: Background work (skip if finding 3 rules it out)

**Files:** Create `claude-work.ts`. Modify the adapter, `claude.test.ts`.

**Interfaces — Produces:** `class ClaudeWork { watch(listener: (rows: AgentWork[]) => void): void; message(message: SDKMessage): void; stop(id: string, stopTask: (taskId: string) => Promise<void>): Promise<void>; disconnect(): void }`.

- [ ] **Step 1:** Failing tests: a shell and a subagent appear as `kind: 'shell'` / `'subagent'`, `running`, `canStop: true`; progress and completion update the same row; `stopWork` goes `stopping` then `stopped` and calls `stopTask` with the SDK task ID; at most `agentActivityLimits.work` rows, finished ones dropped first; a dead query marks live rows `disconnected`; text of a turn the SDK starts itself between turns is not emitted while the row still updates.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement, following `codex-work.ts` for row bounds and text tails.
- [ ] **Step 4:** Run; expect PASS.

### Task 9: Switch Claude over

**Files:**
- Modify: `src/config/constants.ts`, `src/config/settings-store.ts`, `src/setup/provider-setup.ts`, `src/main/index.ts`, `src/agents/acp-thread.ts`, `src/agents/acp-models.ts`
- Modify: `packages/workbench-contract/src/settings.ts`, `apps/web/src/features/settings/{model/provider-status.ts,data/settings-queries.ts}`, `packages/ui/mocks/agent-page/main.tsx`
- Modify: `test/{core,desktop,setup}.test.ts`, `README.md`, `docs/{AGENTS,DECISIONS,SECURITY}.md`
- Rename: `claude-sdk-adapter.ts` to `claude-adapter.ts`, replacing the ACP launcher

- [ ] **Step 1:** Failing tests: the default Claude path is `~/.local/bin/claude` and the override is `YOKAI_CLAUDE`; a saved path whose basename is `claude-agent-acp` is dropped (extend the `codex-acp` rule in `resolveSettings`); setup lists `claudeCli` then `claudeLogin` for Claude and no `claudeAcp`.
- [ ] **Step 2:** Run `pnpm test`; expect those to FAIL.
- [ ] **Step 3:** Rename `claudeAcp` config to `claudeCli`; delete the `claudeAcp` step ID, package, guide and install path; `main` uses `claudeCatalog` in `listAgentModels` and `previewAgentModel`. Remove `'claude'` from `acpThread`'s provider type and its Claude-only branches (mode selector, `elicitation.form` capability, custom-answer handling stays in `agent-questions.ts`).
- [ ] **Step 4:** Move the Claude ACP tests in `core.test.ts` that test shared ACP behavior to `provider: 'cursor'`; delete those covered by `claude.test.ts`. Remove the Claude fixture from `desktop.test.ts`.
- [ ] **Step 5:** Run `grep -rnE "claude-agent-acp|claudeAcp|YOKAI_CLAUDE_ACP" apps packages README.md`. Expected: only the dropped-path rule, its test and DECISIONS history.
- [ ] **Step 6:** Update the docs, including the spec's open risk about subscription use in `SECURITY.md`.
- [ ] **Step 7:** Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:desktop`. Expected: PASS. Report real output.
- [ ] **Step 8:** Manual signed-in smoke test in a disposable folder, with the person's go-ahead: new thread, approval, question, model and mode change, attachment, stop, restart and resume, fork, steer, a background command, and an old bridge thread.
