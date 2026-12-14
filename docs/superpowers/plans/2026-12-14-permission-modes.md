# Approval Limit and Claude Permission Modes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ordinary writes, edits and plans reach the approval card, and a Claude thread's permission mode can be seen and changed.

**Architecture:** A pure function builds approval details for ACP requests without repeating tool input, and `acpThread` reports size denials as turn notices. The mode is one more ACP config option, carried in `AgentModels` and `AgentModelSettings`, so it uses the existing model-setting path and needs no new IPC action.

**Tech Stack:** TypeScript, Electron, ACP SDK 2.12.1, `claude-agent-acp` 0.116.0, Zod, React, `@yokai/ui`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-14-permission-modes-design.md`. Approved mock: `docs/mocks/permission-modes.html`.

## Global Constraints

- Approval limit for ACP requests: 65536 characters (`agentLimits.agentApprovalDetails`). Yokai's own extension tools keep `agentLimits.approvalDetails` (4096).
- A pending approval expires after 600_000 ms.
- Never select an `allow_always` option. Never offer `bypassPermissions`; show it only while it is the current mode.
- Modes are for `claude` only.
- Approval details are never saved to history. The mode is not saved with the thread.
- Copy, verbatim: **Approve plan**, **Keep planning**, **{provider} has a plan**, **Request denied: too large to show**, "Nothing was run."
- Use `@yokai/ui` components and tokens. No new dependencies.
- Work on the checked-out branch. **Do not commit or push unless the user asks.** The tree already has uncommitted changes (including `docs/WORKBENCH.md` and `docs/DESIGN.md`): edit around them, never revert them.

Build and run one core test (from the repository root):

```bash
pnpm --filter "@yokai/workbench-contract..." -r build && pnpm --filter @yokai/desktop build && (cd apps/desktop && node --test --test-name-pattern="NAME" dist/compiled/test/core.test.js)
```

## Review Focus

1. An approval left open longer than the 3-minute prompt deadline: the turn must survive (Task 2).
2. A request bigger than the 256 KiB ACP message limit: denial with a notice, not a disconnected agent (Task 1).
3. A mode the chosen model does not offer (such as Auto): an error, never a silent run in another mode (Task 3).
4. Picking Plan and then another model: the thread stays in Plan (Task 5).
5. Stop while a plan is waiting: the approval is cancelled and no timer closes the agent later (Task 2).

---

### Task 1: Approval details and size denial

**Files:**
- Create: `apps/desktop/src/agents/approval-details.ts`
- Modify: `apps/desktop/src/agents/acp-thread.ts` (`permission`), `apps/desktop/src/agents/adapter.ts` (`TurnContext`), `apps/desktop/src/agents/sessions.ts` (`execute`, `requestApproval`), `apps/desktop/src/config/constants.ts` (`acpLimits.maxMessageBytes`), `packages/workbench-contract/src/agents.ts`
- Test: `apps/desktop/test/core.test.ts`, `apps/desktop/test/fixtures/cursor-acp.mjs`

**Interfaces:**
- Produces:
  - `approvalDetails(toolCall: RequestPermissionRequest['toolCall']): { details: string; kind?: 'plan' }`
  - `TurnContext.requestApproval(description: string, details?: string, signal?: AbortSignal, kind?: 'plan'): Promise<ApprovalOutcome>`
  - `TurnContext.emitNotice?(text: string): void`
  - Contract: `agentLimits.agentApprovalDetails = 65536`; `agentActivityLimits.notices = 4`, `notice = 512`; `approval.kind?: 'plan'`; `approval.details` max `agentApprovalDetails`; `turn.notices?: string[]`

- [ ] **Step 1: Add fixture prompts.** In the `session/prompt` handler, each sends `session/request_permission` in the shape of the existing `approve` branch:
  - `approve write`: title `Write sample`, `rawInput: { file_path: 'sample.txt', content }`, `content: [{ type: 'diff', path: 'sample.txt', oldText: null, newText: content }]`, where `content = 'line\n'.repeat(600)`; options as for `approve`.
  - `approve huge`: the same with `content = 'x'.repeat(200_000)`.
  - `approve plan`: title `Ready to code?`, `kind: 'switch_mode'`, `rawInput: { plan: '1. First\n2. Second' }`; options `exit-plan-auto` (`allow_always`), `exit-plan-default` (`allow_once`), `reject` (`reject_once`).

- [ ] **Step 2: Write the failing test** `ACP approvals show large writes and plans, and report what is too large`. Run an `acpThread({ provider: 'claude', ... })` against the fixture, collecting `requestApproval` arguments and `emitNotice` texts, answering `approved`:

```ts
await run('approve write');
assert.equal(approvals.length, 1);
assert.ok(approvals[0]!.details.length < 4096);            // 3000 characters of content, sent twice by the agent
assert.match(approvals[0]!.details, /line\nline\n/);        // real line breaks
assert.equal(approvals[0]!.kind, undefined);
await run('approve plan');
assert.deepEqual([approvals[1]!.kind, approvals[1]!.details], ['plan', '1. First\n2. Second']);
assert.match(response, /Permission outcome: exit-plan-default/);
await run('approve huge');
assert.equal(approvals.length, 2);
assert.match(response, /Permission outcome: deny/);
assert.match(notices[0]!, /“Write sample” \(\d+ KB\).*up to 64 KB.*Nothing was run\./);
await run('hello');                                        // the agent is still connected
```

  Add a second test, `a turn keeps agent notices and saves them without approval details`: a fake thread calls `emitNotice('Too large')`; assert the snapshot turn's `notices` is `['Too large']` and `storedThread(saved).turns[0].notices` equals it.

- [ ] **Step 3: Run both, expect FAIL** (`emitNotice` never called, no approval for `approve write`). Name pattern: `"too large|agent notices"`.

- [ ] **Step 4: Implement `approvalDetails`.**
  - Plan: `toolCall.kind === 'switch_mode'` and `rawInput.plan` is a non-blank string → `{ details: plan, kind: 'plan' }`.
  - Otherwise: `JSON.stringify({ title, name, kind, input: rawInput, locations, content }, null, 2)`, where `content` drops a diff only if its `newText`, and its `oldText` when non-null, are each equal to a string value somewhere in `rawInput`.
  - Then turn escaped newlines into real ones without touching a literal backslash-n: `.replace(/(?<!\\)((?:\\\\)*)\\n/g, '$1\n')`.

- [ ] **Step 5: Wire it up.**
  - `permission()` uses `approvalDetails`, passes `kind` as the fourth argument, and compares against `agentApprovalDetails`. A request that is otherwise valid but over the limit calls `active.emitNotice?.(…)` then returns the reject outcome. Text: `` `${providerName} asked for “${title}” (${Math.ceil(details.length / 1024)} KB). Yokai can show up to 64 KB, so it denied the request. Nothing was run.` `` with `title` cut to 200 characters.
  - `sessions.ts`: `emitNotice` appends to `turn.notices` (ignored once aborted; keep the last 4; cut to 512); `requestApproval` stores `kind` on the approval in both the pending and settled states.
  - `acpLimits.maxMessageBytes = 4 * 1024 * 1024`.

- [ ] **Step 6: Run the two tests, expect PASS**, then `pnpm test`, expect all pass.

### Task 2: Waiting for an approval

**Files:**
- Modify: `apps/desktop/src/agents/acp-thread.ts` (`acpThread` options and `run`), `apps/desktop/src/agents/sessions.ts`, `apps/desktop/src/config/constants.ts`, `docs/SECURITY.md`
- Test: `apps/desktop/test/core.test.ts`

**Interfaces:**
- Produces: `acpThread({ …, promptMs?: number })` defaulting to `acpLimits.promptMs`; `approvalTimeoutMs = 600_000` exported as `agentApprovalConfig` (move it out of `mockAgentConfig`).

- [ ] **Step 1: Write the failing tests.**
  - `an open approval does not count against the prompt deadline`: `promptMs: 1000`, `requestApproval` resolves `approved` after 1500 ms; `await run('approve')` resolves, then `await run('hello')` resolves.
  - `stopping during a plan approval leaves the agent connected`: `promptMs: 1000`, `requestApproval` aborts the run's controller and rejects with `new YokaiError('CANCELLED', 'x')`; assert `run('approve plan')` rejects with `{ code: 'CANCELLED' }`, wait 1500 ms, then `run('hello')` resolves.
  - `a pending approval expires after ten minutes`: with `context.mock.timers.enable({ apis: ['setTimeout'] })` and a fake thread that awaits `requestApproval`, assert status `pending` after `tick(599_999)` and `expired` after `tick(1)`.

- [ ] **Step 2: Run, expect FAIL** (first: `TIMEOUT`; third: `expired` at 60 s). Name pattern: `"prompt deadline|during a plan|ten minutes"`.

- [ ] **Step 3: Implement.** In `run`, wrap the `TurnContext` so `requestApproval` clears the prompt deadline and, in `finally`, re-arms it for a full `promptMs` only if that turn is still active and not aborted. Give the same wrapped context to `active` and to `mcp.beginTurn`.

- [ ] **Step 4: Run, expect PASS.** Update the 60-second sentence in `docs/SECURITY.md` to 10 minutes and describe the 64 KB limit and the denial notice in its Cursor ACP approval paragraph.

### Task 3: Permission mode in the ACP layer

**Files:**
- Modify: `packages/workbench-contract/src/agents.ts`, `apps/desktop/src/agents/acp-thread.ts` (`modelConfiguration`, `configureSettings`), `apps/desktop/src/agents/acp-models.ts`, `docs/AGENTS.md`
- Test: `apps/desktop/test/core.test.ts`, `apps/desktop/test/fixtures/cursor-acp.mjs`

**Interfaces:**
- Produces:
  - `agentModelSettings.mode?: string`; `agentModelsSchema.mode?: { current: string; options: AgentModel[] }` (the preview schema inherits it)
  - `modelConfiguration(configOptions, { modes }: { modes: boolean })`; callers pass `provider === 'claude'`
  - Live mode change: the existing `setAgentModel` with the current `modelId` and `modelSettings: { mode }`

- [ ] **Step 1: Extend the fixture.** `const modes = process.argv.includes('--modes') || existsSync(path.join(fixtureDirectory, '.modes'))`. When set, `models()` also returns `{ id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: mode, options }` with `default` Manual, `acceptEdits` Accept edits, `plan` Plan, `bypassPermissions` Bypass permissions, and `auto` Auto only while `model !== 'fast'`. `mode` starts at `default`, or `bypassPermissions` with `--bypass`. `set_config_option` sets it. The answer `exit-plan-default` sets `mode = 'default'` and notifies `config_option_update`.

- [ ] **Step 2: Write the failing test** `Claude modes can be chosen, never include bypass, and fail when unavailable`, with `modelsChanged` recording the latest models:

```ts
await run('hello');                                                     // initialSettings: { mode: 'plan' }
assert.equal(models.mode.current, 'plan');
assert.deepEqual(models.mode.options.map(({ id }) => id), ['default', 'acceptEdits', 'plan', 'auto']);
await run('approve plan');
assert.equal(models.mode.current, 'default');
await assert.rejects(adapter.setModel!('standard', { mode: 'bypassPermissions' }), { code: 'INVALID_INPUT' });
await assert.rejects(adapter.setModel!('fast', { mode: 'auto' }), { code: 'INVALID_INPUT' });
```

  and, on a second adapter launched with `--bypass`: `bypassPermissions` is listed while current, and is gone after `setModel('standard', { mode: 'default' })`. A third with `provider: 'cursor'` has `models.mode === undefined`.

- [ ] **Step 3: Run, expect FAIL.** Name pattern: `"Claude modes"`.

- [ ] **Step 4: Implement.** `modelConfiguration` reads the `category: 'mode'` select, and filters out `bypassPermissions` unless it is current. `configureSettings` applies `settings.mode` with `setOption('mode', …, 'permission mode')` after effort and context length. Update `docs/AGENTS.md`: the mode config option, and the message limit (now 4 MiB) where it says 256 KiB.

- [ ] **Step 5: Run, expect PASS**, then `pnpm test`.

### Task 4: Plan card and denial notice

**Files:**
- Modify: `apps/web/src/features/sessions/components/approval-card.tsx`, `apps/web/src/features/sessions/components/agent-conversation.tsx`, `docs/WORKBENCH.md`

**Interfaces:**
- Consumes: `approval.kind`, `turn.notices` (Task 1).

- [ ] **Step 1: Plan variant of `PendingApproval`** when `approval.kind === 'plan'`: heading `{provider} has a plan`; the details rendered with `MarkdownReply` (`text`, `streaming={false}`) in an `inset` block, `max-h-48`, scrollable and focusable, labelled `Plan`; buttons **Approve plan** and **Keep planning**; key hint "approve · Esc keep planning". Shortcuts, `data-agent-confirm` and the `section` label stay.

- [ ] **Step 2: Notices in the reply.** Each of `turn.notices` renders after `TurnActivity` as a `role="status"` block, `rounded-field bg-danger-soft p-3`, with `CircleXIcon`, the title **Request denied: too large to show** in `text-danger`, and the notice text. Add `turn.notices?.length` to `hasReply`.

- [ ] **Step 3: Verify.** `pnpm typecheck && pnpm lint`, expect no errors. Document both in `docs/WORKBENCH.md`.

### Task 5: Mode control

**Files:**
- Create: `apps/web/src/features/sessions/components/mode-select.tsx`
- Modify: `session-composer.tsx`, `new-thread.tsx`, `agent-conversation.tsx` (same folder), `../data/model-choices.ts`, `docs/WORKBENCH.md`, `docs/SECURITY.md`
- Test: `apps/desktop/test/desktop.test.ts`

**Interfaces:**
- Consumes: `AgentModels.mode`, `AgentModelSettings.mode` (Task 3).
- Produces: `ModeSelect({ mode, value, disabled, onChange }: { mode: NonNullable<AgentModels['mode']>; value: string; disabled?: boolean; onChange(mode: string): void })`; `SessionComposer` prop `mode?: ReactNode`; `useModelChoices` also returns `claudeMode: AgentModels['mode']` (from the Claude catalog).

- [ ] **Step 1: Write the failing desktop test** `Claude permission mode is chosen before the first message and kept across a model change`: enable the Claude fixture as existing tests do and write `.modes` beside it; in a new Claude thread draft, choose **Plan** from the **Mode** control, then another model in the Model picker, send `hello`, and assert the **Mode** control reads `Plan`. Then choose **Manual** and assert it reads `Manual`.

- [ ] **Step 2: Run `pnpm test:desktop`, expect FAIL** (no Mode control).

- [ ] **Step 3: Build the control.** `ModeSelect` is `Select` with `label="Mode"`, `variant="outline"`, `side="top"`, `align="end"`, item details `default` "asks first", `acceptEdits` "edits freely", `plan` "no changes", `auto` "Claude decides", `bypassPermissions` "skips checks". `SessionComposer` renders `mode` immediately before the options slot, outside it: `/model` clicks the first button inside that slot.

- [ ] **Step 4: New thread.** Keep the picked mode in its own state. Show the control when the selection is Claude and `claudeMode` exists, with `value = picked ?? claudeMode.current`. On send, merge `{ mode }` into `modelSettings` only when the selection is Claude and a mode was picked.

- [ ] **Step 5: Existing thread.** Choices are `session.models?.mode`, or `claudeMode` while `session.newAgentSession`; none for other providers or history-only threads. `value = session.modelSettings?.mode ?? choices.current`; disabled while `busy`. Choosing: with live models, the `model` action with `modelId: session.models.current` and `modelSettings: { mode }`; otherwise the `switch` action with `provider: 'claude'`, `modelId: session.model?.id` when known, and `{ ...session.modelSettings, mode }`. In `chooseModel`'s switch path, when the target is Claude carry `mode: session.modelSettings?.mode ?? session.models?.mode?.current` into `modelSettings`.

- [ ] **Step 6: Verify.** `pnpm typecheck && pnpm lint && pnpm test && pnpm test:desktop`, expect all pass. Describe the control in `docs/WORKBENCH.md`, and note in the Claude section of `docs/SECURITY.md` that Accept edits and Auto run operations without a Yokai approval card.

- [ ] **Step 7: Check against the real adapter.** `pnpm build && pnpm start`, in a scratch folder: a Claude thread in Manual writing a long file shows a card; a Plan prompt shows the plan and **Approve plan** returns the mode to Manual. Report what was and was not checked.
