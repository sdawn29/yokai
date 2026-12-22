# GitLab Review Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A **Review** tab on a merge request, where any connected provider reviews the change with the checkout to read.

**Architecture:** Main owns the dangerous part: a cleaned, temporary checkout and a locked down, one time agent run. Extensions ask for it through `context.agents`, behind a manifest entry and a native confirmation. The GitLab extension fetches the commit, starts the run in the background and draws the findings with the existing view blocks.

**Tech Stack:** TypeScript, Electron main, Zod, `git` worktrees, the Claude Agent SDK, Codex App Server, ACP (Grok Build, Cursor), Ollama and LM Studio.

**Spec:** docs/superpowers/specs/2026-12-22-gitlab-review-tab-design.md

## Global Constraints

- Nothing from the reviewed branch runs: hooks off, symbolic links off, large file download off, agent settings and `.git` deleted before any agent starts.
- Every approval is refused. Nothing writes to GitLab. The working copy, branch and index are unchanged.
- One review at a time. 10 minute limit. The folder is removed on every ending, and leftovers at the next launch.
- GitLab stays in `extensions/gitlab`. The SDK, contract, main and renderer additions are generic.
- Tests use fake agents and a real temporary git repository. No real agent, account or GitLab.
- No ellipses in UI text. Build from `@yokai/ui`; the look is `docs/mocks/gitlab-mr-pane.html`, states `review-*`.

## Review Focus

- A branch with a `post-checkout` hook through a tracked hooks folder, a symbolic link to `~/.ssh`, and nested `packages/a/.claude/settings.json`: nothing runs, the link is a plain file, the settings are gone.
- Yokai quits or the machine sleeps during a review: no agent process and no folder is left after the next launch.
- A model answers with prose around the list, a fence, or 200 findings: the list is read, or the review fails saying so; never a half drawn screen.
- The person switches project or request while a review runs: it finishes for the request it started on.
- A fetch that fails (no ssh agent, request closed over 14 days): the message says which, and no agent starts.

## Provider limits (checked 2026-12-22)

| Provider | Options | Checked in |
| --- | --- | --- |
| Claude Code | `tools` and `allowedTools` `['Read','Grep','Glob']`, `disallowedTools` `['Bash','Edit','Write','NotebookEdit','WebFetch','WebSearch']`, `permissionMode: 'dontAsk'`, `settingSources: []`, `strictMcpConfig: true`, `persistSession: false`, `settings: { disableAllHooks: true, permissions: { blockReadsOutsideWorkingDirectories: true } }` | code.claude.com Agent SDK and settings reference |
| Codex | thread `sandbox: 'read-only'`, turn `sandboxPolicy: { type: 'readOnly', networkAccess: false }`, `ephemeral`, no `trust_level` | the adapter's own title run |
| Grok Build | `grok --sandbox strict --permission-mode dontAsk` before `agent`, never `--trust` | 1.0.116 `--help` and bundled docs `18-sandbox.md` |
| Cursor | `--sandbox enabled` with `--trust`, ACP session mode `ask` | 2026.12.15 `--help`, the adapter's Q&A mode |

Not confirmed by any document, and settled in Task 3: that Grok's and Cursor's flags take effect under `agent stdio` and `acp`, and how Codex's own MCP servers can be turned off for one thread.

---

### Task 1: The review checkout

**Files:** Create `apps/desktop/src/projects/review-checkout.ts`; Test `apps/desktop/test/review-checkout.test.ts`.

**Interfaces:**
- Produces: `withReviewCheckout<T>(repository: string, commit: string, signal: AbortSignal, run: (folder: string) => Promise<T>): Promise<T>` and `removeLeftoverReviews(): Promise<void>`.

- [ ] **Step 1: Failing tests** in a temporary repository: `a tracked hook does not run` (set `core.hooksPath` to a tracked folder whose `post-checkout` writes a marker; assert no marker); `a link is a plain file`; `agent files are gone at every depth` (assert none of `.claude`, `.codex`, `.cursor`, `.grok`, `.mcp.json`, `.cursorrules`, `AGENTS.md`, `AGENTS.override.md`, `Agents.md`, `CLAUDE.md`, `Claude.md`, `CLAUDE.local.md`, `.git` exists, matched without case); `the working copy is unchanged` (`git status --porcelain` and `HEAD` before and after); `the folder is removed` after success, a thrown error and an abort; `a commit that is not 40 or 64 hex characters is refused`.
- [ ] **Step 2:** `pnpm build && pnpm --filter @yokai/desktop exec node --test dist/compiled/test/review-checkout.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `git -c core.hooksPath=/dev/null -c core.symlinks=false worktree add --detach --force <tmp>/yokai-review-* <commit>` with `GIT_LFS_SKIP_SMUDGE=1`; delete the listed names; `git worktree prune` after removal. `removeLeftoverReviews` deletes `yokai-review-*` in the temporary folder.
- [ ] **Step 4:** Same command. Expected: PASS. **Commit** `feat: cleaned checkout for agent reviews`.

### Task 2: The answer

**Files:** Create `apps/desktop/src/agents/review-answer.ts`; Modify `packages/sdk/src/index.ts`; Test `apps/desktop/test/review-answer.test.ts`.

**Interfaces:**
- Produces: `type ReviewFinding = { level: 'high' | 'medium' | 'low'; file: string; line?: number; title: string; comment: string }` (SDK); `reviewPrompt(instructions: string, readable: boolean): string`; `readFindings(answer: string): ReviewFinding[]`, throwing `YokaiError('INVALID_OUTPUT')`.

- [ ] **Step 1: Failing tests:** a bare JSON array; one inside a fence with prose around it; `[]` is no findings; prose only throws; at most 30 kept, high first; `title` cut at 200 and `comment` at 2000 characters; a `file` that is absolute or contains `..` is dropped.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement** with a Zod schema over the outermost `[...]` in the answer.
- [ ] **Step 4:** Expected: PASS. **Commit** `feat: read an agent's review findings`.

### Task 3: External providers review

**Files:** Modify `agents/adapter.ts` (`ExternalTextTask` gains `'review'`), `claude-adapter.ts`, `codex-adapter.ts`, `grok-adapter.ts`, `cursor-adapter.ts`, `external-text.ts`, `config/constants.ts`, `main/providers.ts`; Test beside each adapter's existing tests.

**Interfaces:**
- Produces: `externalText(create, modelId, 'review', prompt, limit, signal, workspace?: string)`: with `workspace` it runs there instead of an empty folder and does not remove it.

- [ ] **Step 1: Failing tests,** one per provider, with the adapter's existing fake: the launch arguments or SDK options equal the table above; Grok has no `--trust`; Cursor sets mode `ask`; a tool approval request gets `denied`; no Yokai tool bridge or system prompt is added.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** the four launch variants from the table.
- [ ] **Step 4:** Expected: PASS.
- [ ] **Step 5: Probe the three open points.** `codex app-server generate-json-schema` shows whether a thread config can clear `mcp_servers`; use it if so. For Grok and Cursor, **ask the user first** (it uses their accounts): run each on a throwaway folder and ask it to write a file and to read `~/.ssh`. Ledger the results. If a limit does not hold, tell the user before going on; do not ship that provider silently.
- [ ] **Step 6: Commit** `feat: locked down review runs for external agents`.

### Task 4: Local models review

**Files:** Create `agents/review-tools.ts`; Modify `agents/native-thread.ts`, `config/constants.ts`; Test `apps/desktop/test/review-tools.test.ts`.

**Interfaces:**
- Produces: `nativeReview(model: NativeModel, folder: string, prompt: string, changed: string[], signal: AbortSignal): Promise<{ answer: string; readCheckout: boolean }>` with tools `list_files`, `read_file`, `search_files`.

- [ ] **Step 1: Failing tests** with a fake `NativeModel`: a tool call reads a file in the folder; `../` and absolute paths are refused; a result is cut at 32 KiB; after 40 calls the model is asked to answer with no tools; a model without tool support gets the changed files' text (100 KiB in all) and `readCheckout: false`.
- [ ] **Step 2:** Expected: FAIL.
- [ ] **Step 3: Implement** a small loop beside `nativeThread`; reuse `workspacePath` for containment.
- [ ] **Step 4:** Expected: PASS. **Commit** `feat: local models review a checkout`.

### Task 5: `context.agents` for extensions

**Files:** Create `apps/desktop/src/agents/review-run.ts`; Modify `packages/sdk/src/index.ts`, `packages/workbench-contract/src/index.ts` (manifest `reviews`, action result `draft`), `shared/rpc.ts`, `extension/host.ts`, `supervisor.ts`, `manager.ts`, `main/extensions.ts`, `main/index.ts`; Test `core.test.ts`, `desktop/extensions.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces (SDK): `context.agents.list(): Promise<{ id: string; label: string }[]>`; `context.agents.review(input: { folder: string; commit: string; agent: string; instructions: string; changed: string[] }, signal: AbortSignal): Promise<{ findings: ReviewFinding[]; readCheckout: boolean }>`.

- [ ] **Step 1: Failing tests:** an extension without `"reviews": true` gets `FORBIDDEN`; a `folder` that is not the open project's is refused; a second review gets `BUSY`; a refused confirmation gives `CANCELLED` and no checkout; the confirmation names the agent and the spec's risk line for Cursor, Grok and Codex; unloading the extension aborts its run; the trust question names that the extension can ask for reviews.
- [ ] **Step 2:** Expected: FAIL.
- [ ] **Step 3: Implement.** Follow the `credential-get` / `credential-result` pattern, but not tied to one invocation, so a run outlives the action that started it. Main calls `removeLeftoverReviews` at launch.
- [ ] **Step 4:** Expected: PASS. **Commit** `feat: extensions can ask for an agent review`.

### Task 6: The Review tab

**Files:** Create `extensions/gitlab/src/review.ts`; Modify `screens.ts`, `index.ts`, `gitlab.ts` (`fetchHead(project, iid, signal): Promise<string>`), `yokai.json`; Test `gitlab.test.ts`.

**Interfaces:**
- Consumes: Task 5.

- [ ] **Step 1: Failing tests:** the fourth tab `review` with the count as suffix; before a run, an agent select and `Start review`; while running, the agent's name and `Stop`, and `views.refresh` when done; findings as selectable rows with level status, `file:line`, comment and the changed lines; `Edit` shows a textarea and keeps the text; `Send to thread` returns `draft` with only the ticked findings; no findings, stopped, failed and stale (the request's `sha` moved) screens; `readCheckout: false` says the rest was not read; a failed fetch names a request closed over 14 days.
- [ ] **Step 2:** Expected: FAIL.
- [ ] **Step 3: Implement.** `git fetch origin refs/merge-requests/<iid>/head`, then `git rev-parse FETCH_HEAD`. Runs are kept in memory, keyed by folder and request.
- [ ] **Step 4:** Expected: PASS. **Commit** `feat(gitlab): review a merge request with an agent`.

### Task 7: The window, the app and the docs

**Files:** Modify `apps/web/src/features/extension-views/components/view-screen.tsx` (`draft`), the composer's draft store, `docs/{EXTENSIONS,SECURITY,AGENTS,ROADMAP}.md`; Test `desktop/extensions.test.ts`.

- [ ] **Step 1: Failing app test:** with the mock agent: Review tab, **Start review**, confirm, findings, untick one, **Send to thread**, the message box holds the rest and nothing was sent.
- [ ] **Step 2:** Expected: FAIL. **Step 3:** Implement: `draft` appends to the open thread's message box.
- [ ] **Step 4:** `pnpm test && pnpm test:desktop && pnpm typecheck && pnpm lint`. Expected: all pass.
- [ ] **Step 5:** Compare with the mock by screenshot, dark and light, narrowest pane. Fix or list differences. Write the provider limits into `docs/SECURITY.md`. **Commit** `docs: GitLab review tab`.
