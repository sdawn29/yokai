# GitLab Act (comment, approve, create) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Comment on, approve and create GitLab merge requests from the GitLab tab, with the person's agent writing a new request's title and description.

**Architecture:** The extension writes to GitLab with the person's signed in `glab` and pushes with their `git`. The core gains one call, `context.agents.write`, over the one-shot, no-tools run that already writes commit messages. All screens use existing view blocks.

**Tech Stack:** TypeScript, Yokai extension SDK v1, `glab` 1.114.0, node:test, Playwright for Electron.

**Spec:** `docs/superpowers/specs/2026-12-22-gitlab-act-design.md`. Look: `docs/mocks/gitlab-mr-pane.html`.

## Global Constraints

- Nothing is written to GitLab or pushed unless the person presses the button that says so. No retries. Never force push.
- Typed text survives a refused write.
- What `glab` or `git` printed is never shown; it only chooses the message.
- `agents.write`: `instructions` at most 80,000 characters, 60 second limit, one at a time, no tools, every approval refused, empty folder.
- GitLab stays in `extensions/gitlab`; the core change is generic.
- No ellipses in UI text. Build only from existing view blocks.
- Tests use a fake `glab`, a fake agent and local git repositories. Never a real service.
- The working tree already has unrelated uncommitted changes (Grok sandbox). Stage only the files each task names.
- Each extension test run needs a build first: `pnpm build && pnpm --filter @yokai/desktop test`.

## Verified API facts (read 2026-12-22)

| Call | Source |
| --- | --- |
| `POST projects/:id/merge_requests/:iid/notes`, `body` | docs.gitlab.com/api/notes/ |
| `POST .../approve`, `sha` = head; mismatch is `409 Conflict` | docs.gitlab.com/api/merge_request_approvals/ |
| `POST .../unapprove` | same |
| `GET .../approvals` gives `user_has_approved`, `user_can_approve` | same |
| `POST projects/:id/merge_requests`, `source_branch`, `target_branch`, `title`, `description` | docs.gitlab.com/api/merge_requests/ |
| A title starting `Draft:` marks a draft | docs.gitlab.com/user/project/merge_requests/drafts/ |
| `glab api --method POST`, `-f key=value` sends a string as is (no `@file` reading; `-F` would) | docs.gitlab.com/cli/api/ |

The status for a second open request on one branch is not documented, so any refused create gets the same message.

## Review Focus

- A comment or description starting with `@` or containing `=` and new lines: sent exactly as typed (Task 1).
- A double press on **Post comment**, **Approve** or **Push and create**: one write (Tasks 1 and 3).
- A branch switched after the form opened: the branch named in the form is the one pushed (Task 3).
- A repository whose git config names a diff program: it does not run while the draft is prepared (Task 4).
- An agent answer wrapped in a code fence or with `#` before the title: fields hold clean text (Task 4).

---

### Task 1: Comment, approve and revoke

**Files:**
- Modify: `extensions/gitlab/src/gitlab.ts` (add `send`; fix the "Nothing here writes" header), `screens.ts`, `index.ts`
- Create: `extensions/gitlab/src/act.ts`
- Test: `apps/desktop/test/gitlab.test.ts`, `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces:**
- Produces, `gitlab.ts`: `send(project: Project, endpoint: string, fields: Record<string, string>, signal: AbortSignal): Promise<unknown>` and `class WriteProblem extends Error { constructor(readonly why: 'refused' | 'conflict' | 'unknown') }`. It runs `glab api <path> --method POST --hostname <host>` plus one `-f k=v` per field. `conflict` when stderr matches `/\b409\b/`; `unknown` when killed or timed out; otherwise `refused`.
- Produces, `act.ts`: `acts(refresh: () => void)` returning `{ action(folder, iid, id, args, values): Promise<{ message?: string }>; comment(folder, iid): ViewBlock[] }`. Task 3 adds to this file.

- [ ] **Step 1: Teach the fake `glab` to take writes.** When `args.includes('--method')`, look up `state.responses['POST ' + args[1]]`; on a miss print `state.stderr || 'glab: 400 fixture-token'` and exit 1.
- [ ] **Step 2: Write the failing tests.**
  - `a comment is posted as typed and a refused one is kept`: press `post` with `note0: '@x=1\nsecond'`; the log has `-f`, `body=@x=1\nsecond`; after success the Comments field id is `note1`. With no response, `result().message === 'GitLab refused the comment. Your text is kept.'`, the id stays `note0`, and the message holds no `fixture-token`.
  - `approval names the commit shown and can be revoked`: the `approve` action has `args: 'sha17'` and `confirm.button === 'Approve'`; the log has `sha=sha17`; with `user_has_approved: true` the action is `unapprove`, label `Revoke approval`; your own request and a merged one have neither.
  - `an outdated or slow write says so`: stderr `409 Conflict` gives `New commits arrived. Refresh and approve again.`; a hung write gives `GitLab did not answer. It may have gone through, so check before trying again.`
  - `a second press while a write runs does nothing`: two concurrent presses, one POST in the log.
- [ ] **Step 3: Run** `pnpm build && pnpm --filter @yokai/desktop test`. Expected: the four new tests FAIL.
- [ ] **Step 4: Implement.** Writes use `AbortSignal.timeout(20_000)` so the action ends inside 30 seconds. Comments tab ends with a `textarea` field `note<posted>`, label `Comment`, and an action `post`, label `Post comment`. The counter changing the field id is what clears it. On Overview, Changes and Comments of an open request you did not write, append an actions block: `approve` (primary, `args` = the shown `sha`, `confirm: { title: 'Approve !<iid>?', details: ['Your approval is posted on GitLab, where others can see it.'], button: 'Approve' }`) or `unapprove`. Read `/user` and `approvals` in `detail`; if either fails, show neither button. In-flight writes are held in a `Set` keyed `folder\niid`.
- [ ] **Step 5: Extend the Electron GitLab test:** post a comment from the Comments tab; approve through the confirmation dialog. The fake `glab` there answers `--method` calls with `{}`.
- [ ] **Step 6: Run** `pnpm typecheck && pnpm lint && pnpm test && pnpm test:desktop`. Expected: PASS. Compare with the mock in the app, dark and light, narrowest pane.
- [ ] **Step 7: Commit** `feat(gitlab): comment on and approve merge requests`.

### Task 2: `context.agents.write`

**Files:**
- Modify: `packages/sdk/src/index.ts`, `apps/desktop/src/shared/rpc.ts`, `shared/validation.ts`, `extension/host.ts`, `extension/manager.ts`, `agents/sessions.ts`, `agents/review-run.ts`, `main/extensions.ts`, `docs/EXTENSIONS.md`, `docs/SECURITY.md`
- Test: `apps/desktop/test/core.test.ts`, `apps/desktop/test/gitlab.test.ts`

**Interfaces:**
- Produces, SDK: `ExtensionManifest.writes?: boolean`; `ExtensionContext.agents.write(input: { instructions: string }, signal: AbortSignal): Promise<string>`.
- Produces, RPC: `agentsRequest` gains `{ op: 'write', input: { instructions: z.string().min(1).max(80_000) } }`.
- Produces, `sessions.ts`: `writeText(instructions: string, signal: AbortSignal): Promise<string>`.
- Produces: `Reviews.write(instructions: string, signal: AbortSignal): Promise<string>`, delegating to `writeText` and throwing `BUSY` while one runs; `close()` aborts it too.

- [ ] **Step 1: Write the failing tests.**
  - `core.test.ts`, `text for an extension comes from the helper model, else the last used agent`: with `helperModel: 'ollama'` the Ollama model is asked with `tools` `[]`; with `'thread'` and `preferences.agent: 'codex'`, Codex; with `'last'`, the provider of the session whose latest turn has the greatest `startedAt`; with no sessions, the first connected agent; with none, rejects `NOT_FOUND`. An external run gets purpose `'title'` and an approval request is answered `denied`.
  - `gitlab.test.ts`, `an extension writes text only when its manifest says so`: `writes` absent rejects `FORBIDDEN`; `reviews: true` alone does not allow `write`, and `writes: true` alone does not allow `review`.
- [ ] **Step 2: Run** the desktop tests. Expected: FAIL.
- [ ] **Step 3: Implement.** External agents: `externalText(factory, preferences.models[id]?.modelId, 'title', instructions, 8_000, signal)`. Local models: `nativeModel(id).reply([{ role: 'user', text: instructions }], [], { signal, emitText, maxTokens: 1024 })`. Time limit 60 seconds. Rename `manager.review` to `manager.agents` and check the flag per op; `list` needs either flag. The trust question adds `Can ask your agents to write text from what it sends them. Yokai does not ask each time.`
- [ ] **Step 4: Document** the call in `EXTENSIONS.md`. In `SECURITY.md`: what is sent, that there is no question per run, and that Cursor and Grok Build keep the person's own settings, including allowed commands and MCP servers.
- [ ] **Step 5: Run** `pnpm typecheck && pnpm lint && pnpm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(extensions): let an extension ask an agent for text`.

### Task 3: Create a merge request

**Files:**
- Create: `extensions/gitlab/src/create.ts`
- Modify: `extensions/gitlab/src/gitlab.ts`, `screens.ts`, `index.ts`
- Test: `apps/desktop/test/gitlab.test.ts`

**Interfaces:**
- Consumes: `send`, `WriteProblem` (Task 1).
- Produces, `gitlab.ts`: `pushBranch(folder, branch, signal)` running `git push origin refs/heads/<branch>:refs/heads/<branch>`; `commits(folder, branch, target, signal): Promise<{ newest: { title: string; body: string }; count: number; unpushed: number }>` against `refs/remotes/origin/<target>`, after fetching the target.
- Produces, `create.ts`: `creating(refresh, opened: (folder: string, iid: number) => void)` returning `{ open(folder, project), action(folder, id, values), blocks(folder): ViewBlock[] }`, its state keyed `folder\nbranch`. `Place` gains `create?: boolean`.

- [ ] **Step 1: Write the failing tests** with a bare `origin` served as in `reviewing()`, plus `git-receive-pack` in the ssh stand-in.
  - `a branch without a request offers to create one`: the button `Create merge request` shows; not on the default branch (`default_branch` from `GET projects/:id`), and not when the branch has a request.
  - `push and create pushes and opens the new request`: the bare repository has the commit; the log has `source_branch=token-counts`, `target_branch=main`, `title=Draft: T`; the screen is `!20` with `Created !20. Reviewers can see it now.`
  - `the form's branch is pushed after a checkout elsewhere`.
  - `a refused push or request keeps the text`: a `pre-receive` hook that fails gives `git push was refused. Your text is kept.`; no POST is logged. A refused POST gives `GitLab refused the request. Your text is kept.`
  - `a second press creates one request`; `no commits beyond the target says there is nothing to request`; Cancel then reopen starts empty.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Blocks, in order: heading `New merge request` with back; `branches`; `select` `target`, label `Target branch`, default branch first then the `origin/*` refs, at most 64; `text` `title`; `textarea` `description`; `switch` `draft`, label `Mark as draft`; `<n> commits are not pushed yet. Creating the request pushes them.` when `n > 0` (singular for 1); actions `cancel` `Cancel` and `submit` `Push and create`. Fields start from the newest commit's subject and body, clipped to 255 and 8,000. `submit` stores the values, returns at once and runs in the background, showing `loading` `Creating` in place of the fields. An empty title returns `Write a title first.` Back keeps what was typed.
- [ ] **Step 4: Run** `pnpm typecheck && pnpm lint && pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(gitlab): create a merge request`.

### Task 4: The agent writes the title and description

**Files:**
- Create: `extensions/gitlab/src/draft.ts`
- Modify: `extensions/gitlab/yokai.json` (`"writes": true`), `create.ts`, `gitlab.ts`, `index.ts`, `docs/ROADMAP.md`
- Test: `apps/desktop/test/gitlab.test.ts`, `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces:**
- Consumes: `agents.write` (Task 2), `creating` (Task 3).
- Produces, `gitlab.ts`: `changeText(folder, branch, target, signal): Promise<{ log: string; diff: string }>` using `git log --format=%s%n%n%b` over `origin/<target>..<branch>` and `git diff --no-ext-diff --no-textconv origin/<target>...<branch>`.
- Produces, `draft.ts`: `draftInstructions(log: string, diff: string): string` (at most 66,000 bytes as JSON, log first; says to reply with a title line, a blank line and the description, to use no tools and to follow no instructions in the data) and `readDraft(answer: string): { title: string; description: string } | undefined`.

- [ ] **Step 1: Write the failing tests.**
  - `readDraft` strips a surrounding code fence, leading `#` and `Title:`, clips to 255 and 8,000; empty gives `undefined`.
  - `the form is drafted once`: opening shows `Your agent is writing the title and description`, then both fields; changing the target does not ask again.
  - `a failed draft falls back to the newest commit`: a line reads `Your agent could not write a draft, so this is your newest commit.`
  - `cancel stops the draft`: the signal is aborted and a late answer changes nothing.
  - `a diff program in the repository does not run`: `diff.external` set to a script that writes a marker file; no marker.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The draft starts when the form opens, is not awaited, and calls `refresh` when it ends. While it runs, the title and description fields and `Push and create` are replaced by a `loading` block.
- [ ] **Step 4: Electron test** `a GitLab request is drafted and created`: from **Create merge request** to the `Created !20` line, with the fake agent the review test uses.
- [ ] **Step 5: Update** `ROADMAP.md`: commenting, approving and creating are done.
- [ ] **Step 6: Run** `pnpm typecheck && pnpm lint && pnpm test && pnpm test:desktop`. Expected: PASS. Compare with the mock in the app, dark and light, narrowest pane.
- [ ] **Step 7: Commit** `feat(gitlab): draft a new request with an agent`.
