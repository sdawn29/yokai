# GitLab Merge Requests, Part 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A GitLab extension whose right pane tab shows the open project's merge requests, read only.

**Architecture:** Extensions declare the programs they run and get just enough environment for them. Yokai remembers trusted extensions across restarts and gains a few generic view blocks. `extensions/gitlab` uses only the public SDK and reads GitLab with `glab api`.

**Tech Stack:** TypeScript, Zod, Electron utility process, React with `@yokai/ui`, `node:test`, Playwright Electron, glab 1.114.0.

**Spec:** `docs/superpowers/specs/2026-12-22-gitlab-merge-requests-design.md`. Mock: `docs/mocks/gitlab-mr-pane.html` (source `packages/ui/mocks/gitlab-mr-pane/main.tsx`).

## Global Constraints

- Nothing writes to GitLab. Every call is `glab api <GET endpoint> --hostname <host>` or `glab auth status --hostname <host>`. No `-X`, `-f` or `-F`.
- Tests never run the real `glab`, reach GitLab or read a real sign-in.
- GitLab stays out of `apps/` and `packages/`: new blocks are generic.
- No ellipses in UI text. Follow `docs/DESIGN.md`; build from `@yokai/ui`; do not restyle shared components.
- Limits: program call 20 s; view and action host calls 30 s (activation stays 5 s); view content 98,304 bytes; diff 61,440 bytes; 200 rows per list; 40 blocks.
- Programs get arguments as a list, never through a shell, and the call's `AbortSignal`.
- Run with `export PATH=$HOME/.nvm/versions/node/v24.14.1/bin:$PATH`.
- Commit after each task, ending the message with `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`.

## Review Focus

- A proxy, custom CA or moved glab config folder: the variables that locate them reach the extension, and `GITLAB_TOKEN` does not (Task 1).
- A disabled extension stays disabled after restart (Task 2).
- A remote URL with a user and password, a port or nested groups: the host and path are right and the credentials appear nowhere on screen (Task 5).
- Long GitLab text (255 character title, 100 KB description, 80 comments): the screen still draws, saying what is left out (Task 6).
- A request closed or merged between the list and opening it: it opens and shows its state (Task 6).

## Assumptions about GitLab

Read on 2026-12-22 from docs.gitlab.com (`cli/api`, `cli/auth/status`, and `api/merge_requests`, `discussions`, `merge_request_approvals`, `pipelines`, `jobs`, `users`). Not stated there, so written defensively:

- Exit codes are not documented: any non-zero exit is a failure.
- `sha` on a listed request and the project pipelines list (`sha`, `status`) give row pipeline status. No match shows no status.
- `head_pipeline` could not be confirmed and is not used.

---

### Task 1: Extensions can run programs

**Files:**
- Modify: `packages/sdk/src/index.ts`, `apps/desktop/src/shared/validation.ts`, `apps/desktop/src/config/constants.ts`, `apps/desktop/src/main/extensions.ts`, `apps/desktop/src/extension/manager.ts`, the spec ("Running `glab`")
- Create: `apps/desktop/src/extension/program-environment.ts`
- Test: `apps/desktop/test/core.test.ts`

**Interfaces:**
- Produces: `ExtensionManifest.programs?: string[]` (each `^[a-z0-9][a-z0-9._-]{0,63}$`, at most 8, unique). `programEnvironment(programs: readonly string[] | undefined, env: NodeJS.ProcessEnv, fallback: readonly string[], system: readonly string[]): Promise<Record<string, string>>`. `ExtensionManager`'s `spawn` may return `Transport | Promise<Transport>`. `desktopLimits.viewCallMs = 30_000`.

- [ ] **Step 1: Failing tests** in `core.test.ts`:
  - `a manifest names programs, never paths`: `['glab']` parses; `['/bin/sh']`, `['a b']`, `['glab','glab']` fail.
  - `only an extension that names programs gets an environment`: no programs gives `{}`. With `['glab']`, a temp folder holding an executable `glab` on `PATH`, and `env` also holding `HOME`, `HTTPS_PROXY`, `GLAB_CONFIG_DIR`, `GITLAB_TOKEN`, `SECRET`: the result's keys are `HOME, PATH, HTTPS_PROXY, GLAB_CONFIG_DIR`; `PATH` starts with the temp folder and includes `system`.
  - `a slow view gets longer than a slow activation`: a fixture whose render waits 6 s resolves.
- [ ] **Step 2: Run** `pnpm --filter @yokai/desktop build && node --test apps/desktop/dist/compiled/test/core.test.js`. Expected: the three fail.
- [ ] **Step 3: Implement.** `PATH` is the folders where programs were found (the person's `PATH`, then `fallback`), then `fallback`, then `system`, without repeats. Copied when set: `HOME USER TMPDIR XDG_CONFIG_HOME GLAB_CONFIG_DIR HTTP_PROXY HTTPS_PROXY NO_PROXY http_proxy https_proxy no_proxy`. Callers pass `setupConfig.fallbackDirectories` and `systemDirectories`. `manager.activate` awaits `spawn`; `view` and `action` pass `viewCallMs` to `host.call`. Add the copied variables to the spec's sentence about `HOME` and `PATH`.
- [ ] **Step 4: Run again.** Expected: pass.
- [ ] **Step 5: Commit** `feat(extensions): let an extension name the programs it runs`.

### Task 2: Trust survives a restart

**Files:**
- Create: `apps/desktop/src/extension/trust-store.ts`
- Modify: `apps/desktop/src/extension/discovery.ts`, `manager.ts`, `apps/desktop/src/main/extensions.ts`, `index.ts`, `handlers.ts`, `preload.ts`, `packages/workbench-contract/src/{index,channels}.ts`, `apps/web/src/platform/{contracts,desktop-client,browser-client}.ts`, `apps/web/src/features/extensions/{data/extension-mutations.ts,extensions-page.tsx}`, `apps/desktop/test/desktop/*.ts` (button name), `docs/SECURITY.md`
- Test: `apps/desktop/test/core.test.ts`, `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces:**
- Produces: `Candidate.hash: string` (SHA-256 of `yokai.json` bytes then entry bytes). `class TrustStore { constructor(filename: string); load(): Promise<Trusted[]>; save(entry: Trusted): Promise<void>; remove(id: string): Promise<void> }` with `Trusted = { id: string; root: string; hash: string; enabled: boolean }`. `ExtensionManager.remove(id: string): Promise<void>`. `restoreExtensions(): Promise<void>`. Action `removeExtension({ id }): 'removed' | null`.

- [ ] **Step 1: Failing tests.**
  - core: `discovery hashes the manifest and the entry` (changing either changes `hash`); `saved trust round trips and a broken file reads as none`; `removing an extension frees its id`.
  - Electron: `a trusted extension is back after a restart, disabled if left so, and asks again when changed`; `Remove forgets it`.
- [ ] **Step 2: Run** `pnpm build && pnpm --filter @yokai/desktop test && pnpm test:desktop`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Write the file as `preferences-store.ts` does (temporary file, rename, mode 0600), at `userData/trusted-extensions.json`. After the window loads, restore each saved entry: same `id` and `hash` installs it (and disables it if saved so); a changed one asks again; a missing folder is skipped and kept. `setEnabled` saves the flag. Copy, exact: button `Trust this extension`; body `Allow this folder to run code with your user account until you remove it. Only continue if you trust its contents.`; a details line `Runs: glab, git` when programs are named; page description `Manage the extensions you trust.`; a `danger` button `Remove`, confirmed with title `Remove <name>?` and button `Remove extension`. Removing keeps the Keychain token.
- [ ] **Step 4: Run again.** Expected: pass.
- [ ] **Step 5: Commit** `feat(extensions): remember trusted extensions`.

### Task 3: New view blocks, main side

**Files:**
- Modify: `packages/workbench-contract/src/views.ts` and the file defining `viewContribution`, `packages/sdk/src/index.ts`, `apps/desktop/src/extension/screens.ts`, `docs/EXTENSIONS.md`
- Test: `apps/desktop/test/core.test.ts`

**Interfaces (additions; SDK types mirror the contract):**

```ts
ViewContribution.icon?: 'branch'
ViewRow.open?: { id: string; args?: Json }      // pressing the row
ViewRow.lines?: { added: number; removed: number }
ViewRow.diff?: string                           // drawn under the row; limit diffBytes
ViewRow.title, heading title: up to 256 characters
ViewAction.link?: string                        // https only, no user info; opens, never calls the extension
text:    { strong?: boolean; copy?: boolean }
heading: { back?: { id: string; args?: Json }; link?: string }
field:   kind 'tabs' (a choice, like segments); options[].suffix?: string (max 8)
{ type: 'branches'; source: string; target: string }               // max 256 each
{ type: 'comment'; author: string; time: string; file?: string; text: string }
```

- [ ] **Step 1: Failing tests:** `new blocks are accepted and checked` (a valid view with each; `link: 'http://x'` and `'https://u:p@x'` refused; `tabs` without its value refused); `pressing a row or Back sends main's own arguments` (`Screens.resolve` returns `args` from the stored row `open` and heading `back`; an unknown id throws); `a link button cannot be sent to the extension`.
- [ ] **Step 2: Run** the core tests. Expected: fail.
- [ ] **Step 3: Implement.** In `resolve`, a row's buttons are `[...actions, open]`; without a row, heading `back` joins the buttons; buttons with `link` are dropped. `back` counts in the unique action id check.
- [ ] **Step 4: Run again.** Expected: pass.
- [ ] **Step 5: Commit** `feat(extensions): add blocks for lists that open, tabs, branches and comments`.

### Task 4: Draw the new blocks

**Files:**
- Modify: `apps/web/src/features/extension-views/components/view-blocks.tsx`, `view-screen.tsx`, `apps/web/src/features/sessions/components/home-utility.tsx`, `extensions/example/src/index.ts` and `yokai.json` (the Blocks view shows each addition)
- Test: `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces:**
- Consumes: Task 3. Produces: `Screen.open(url: string): void`, which calls `workbenchClient.agents.openReplyLink` or its existing equivalent.

- [ ] **Step 1: Failing Electron test** `the example view's new blocks can be used with the keyboard`: a row opens with Enter; tabs move with arrow keys and redraw; Back returns; the copy button copies the source branch; a link reaches `shell.openExternal` (stubbed); the pane tab shows the branch icon.
- [ ] **Step 2: Run** `pnpm test:desktop`. Expected: fail.
- [ ] **Step 3: Implement** with `FlatTabs compact` (wrapped as the mock does at narrow widths), `IconButton` (`Back`; the header link is named `Open in browser`), `CopyButton`, `StatusLabel`, `ArrowRightIcon` labelled `into`, `BranchIcon`, `FileTypeIcon` for rows with `lines`, and the existing diff line styles. A pressable row is a `button` with the mock's `Item` classes; its actions stay outside it. Icons align to the first line (`flex h-lh shrink-0 items-center text-ui`).
- [ ] **Step 4: Run again,** then `pnpm typecheck && pnpm lint`. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): draw the new extension view blocks`.

### Task 5: Read GitLab

**Files:**
- Create: `extensions/gitlab/{package.json,tsconfig.json,yokai.json}`, `extensions/gitlab/src/gitlab.ts`
- Modify: root `package.json` (build filter `@yokai/gitlab`), `pnpm-lock.yaml`, `apps/desktop/package.json` (test list adds `gitlab.test.js`)
- Test: `apps/desktop/test/gitlab.test.ts`

**Interfaces:**
- Produces:

```ts
type Project = { host: string; path: string; branch?: string };
type Problem = 'no-project' | 'not-gitlab' | 'no-tool' | 'signin' | 'failed';
class GitLabProblem extends Error { constructor(readonly problem: Problem, readonly host?: string) }
parseRemote(url: string): { host: string; path: string } | undefined
openProject(folder: string | undefined, signal: AbortSignal): Promise<Project>
get(project: Project, endpoint: string, signal: AbortSignal): Promise<unknown> // endpoint is after projects/<encoded path>/
```

`yokai.json`: id `yokai.gitlab`, name `GitLab`, `programs: ["glab", "git"]`, one view `yokai.gitlab.requests`, title `Merge requests`, location `pane`, icon `branch`.

- [ ] **Step 1: Failing tests.** Fake `glab` is a script with `#!${process.execPath}` that answers from a JSON file in the temp folder and appends its arguments to a log; `git` is real, on a temporary repository.
  - `remotes parse without their credentials`: `git@gitlab.com:a/b/c.git`, `https://user:pw@git.example.com:8443/a/b`, `ssh://git@host:22/a/b.git`; `/local/path` gives `undefined`.
  - `each setup problem is told apart`: no folder or no repository → `no-project`; no `origin`, or host `github.com` or `bitbucket.org` → `not-gitlab`; `glab` missing → `no-tool`; `auth status` non-zero → `signin`; failing `api` → `failed`.
  - `calls only read`: the log holds only `api projects/a%2Fb%2Fc/... --hostname ...` and `auth status`.
  - `a call that hangs or is cancelled is stopped`.
- [ ] **Step 2: Run** `pnpm build && node --test apps/desktop/dist/compiled/test/gitlab.test.js`. Expected: fail.
- [ ] **Step 3: Implement** with `execFile` (`timeout: 20_000`, `maxBuffer: 2 MiB`, `signal`) and `git -C <folder> remote get-url origin` and `branch --show-current`. Errors never carry the program's output.
- [ ] **Step 4: Run again.** Expected: pass.
- [ ] **Step 5: Commit** `feat(gitlab): read a project's GitLab with glab`.

### Task 6: The merge request screens

**Files:**
- Create: `extensions/gitlab/src/index.ts`, `src/screens.ts`
- Test: `apps/desktop/test/gitlab.test.ts` (through `ExtensionManager.view` and `.action`, so every screen passes the real validation)

**Interfaces:**
- Consumes: Task 5, Task 3.
- Produces: state per folder `{ whose: 'review' | 'yours'; open?: number; tab: 'overview' | 'changes' | 'comments'; file?: string }`. Actions `open` (args: iid), `back`, `file` (args: path), `refresh`; fields `whose`, `tab`.

Endpoints: `merge_requests?state=opened&per_page=100&page=1` (page 2 if full), `pipelines?per_page=100`, `merge_requests/:iid`, `/pipelines`, `/approvals`, `/diffs?per_page=100`, `/discussions?per_page=100`, `pipelines/:id/jobs?per_page=100`; current user is `api user`, so `get` treats an endpoint starting with `/` as not under the project.

Screens, copy from the mock:
- List: `group/path` and Refresh; list `This branch` (or `<branch> has no merge request.`); tabs `For review` / `Yours` with counts; searchable list, meta `!17, alex, 3 days ago`, pipeline status. Empty: `Nothing to review`, `New requests from others appear here.`
- Detail header: heading `!17` with back and link; strong title; status `Open` / `Merged` / `Closed`; `author, age`; branches; tabs with counts.
- Overview: conflicts notice; description; rows for pipeline (failed job names) and approval.
- Changes: one row per file with line counts; pressing toggles its diff. `collapsed`, `too_large` or over the limit: `This file is too large to show` and the link.
- Comments: newest 30 non-system notes, each cut at 2,000 characters; `No comments yet`.
- Setup: `glab` missing, sign in (`glab auth login --hostname <host>` as copy text), not GitLab, no project, `This request could not be loaded` / `Try again`, each with `Check again` where the spec says.

- [ ] **Step 1: Failing tests:** `the list splits by author and puts this branch first`; `an open request shows overview, one diff and its comments`; `long text and many files still draw` (255 character title, 100 KB description cut with `The rest is in GitLab.`, 80 comments with `Only the newest 30 are shown.`, 200 changed files with 100 KB of diffs); `a request merged since the list shows Merged`; `each setup problem has its screen`; `each project keeps its own place`.
- [ ] **Step 2: Run** the gitlab tests. Expected: fail.
- [ ] **Step 3: Implement.** Fetch in parallel under `AbortSignal.any([signal, AbortSignal.timeout(25_000)])`. Check every response field's type before use. Ages use `Intl.RelativeTimeFormat`. Only the open file's diff is sent.
- [ ] **Step 4: Run again,** then `pnpm typecheck && pnpm lint`. Expected: pass.
- [ ] **Step 5: Commit** `feat(gitlab): show merge requests in the right pane`.

### Task 7: In the app

**Files:**
- Test: `apps/desktop/test/desktop/extensions.test.ts`
- Modify: `docs/EXTENSIONS.md`, `docs/DESIGN.md` if a pattern changed, `docs/ROADMAP.md`

- [ ] **Step 1: Electron test** `GitLab merge requests open from the pane to a diff`: trust `extensions/gitlab` with the fake `glab` first on `PATH`, open the pane tab, open a request, choose Changes, press a file and read a diff line.
- [ ] **Step 2: Run** `pnpm test && pnpm test:desktop && pnpm typecheck && pnpm lint`. Expected: all pass.
- [ ] **Step 3: Compare with the mock** by screenshot in the app, dark and light, at the narrowest pane. Fix what differs; list what was left.
- [ ] **Step 4: Commit** `docs: GitLab merge requests`.
