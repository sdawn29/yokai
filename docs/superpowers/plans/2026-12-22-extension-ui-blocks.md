# Extension UI Building Blocks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extensions describe screens as data, with inputs, actions, dialogs, live refresh and a right-pane placement, and Yokai draws them.

**Architecture:** Zod block schemas in `workbench-contract`. The extension worker renders and handles actions; Electron main keeps the last content sent for each view, checks every action against it and asks for confirmation; the renderer maps blocks to `@yokai/ui`.

**Tech Stack:** TypeScript (strict), Zod 4.6.7, Electron, React, TanStack Query and Router, `node:test`, Playwright for Electron. No new dependencies.

**Spec:** [docs/superpowers/specs/2026-12-22-extension-ui-blocks-design.md](../specs/2026-12-22-extension-ui-blocks-design.md)

## Global Constraints

- Node `>=24.14.1`. The default `node` on this machine is 20: run `export PATH=$HOME/.nvm/versions/node/v24.14.1/bin:$PATH` first.
- No extension HTML, CSS, scripts, class names, colors, sizes or icons reach the window.
- `sdkVersion` stays 1. Existing function-style views and `text`/`command` blocks work unchanged.
- Limits: content 96 KiB, 40 blocks (nested included), 200 rows in a list, 8 actions in a group, diff 60 KiB, typed values 64 KiB per action, refresh at most four a second per view, host call 5 s.
- No password field. No ellipses in UI text.
- `docs/DESIGN.md` rules apply; build from `@yokai/ui`; verify in the Electron app, never `apps/web` alone.
- Confirmation is a safeguard, not a security boundary. Do not describe it as one.

## Review Focus

1. A double click on an action button: one handler call, not two (Task 4).
2. A button clicked just as a refresh changed the screen: refused, nothing run with the old `args` (Task 2).
3. An extension disabled while its view or dialog is open: "Extension view unavailable", no stale dialog (Task 4).
4. A refresh that removes a ticked row or a typed field: it is not sent with the next action (Task 4).
5. A thread with a saved pane tab whose extension is no longer installed: the thread opens, the tab is hidden (Task 5).

## File Structure

| File | Holds |
|---|---|
| `packages/workbench-contract/src/views.ts` (new) | Block, action and result schemas |
| `packages/sdk/src/index.ts` | The same shapes as plain types |
| `apps/desktop/src/extension/screens.ts` (new) | Main's stored content, lookup and input checks |
| `apps/desktop/src/extension/{host,manager,supervisor}.ts`, `shared/{rpc,validation}.ts` | Action and refresh messages |
| `apps/web/src/features/extension-views/screen-state.ts` (new) | Pure merge of typed input with new content |
| `apps/web/src/features/extension-views/components/{view-screen,view-blocks}.tsx` (new) | Shared by page and pane: actions, dialog, drawing |

---

### Task 1: Block contract and SDK types

**Files:**
- Create: `packages/workbench-contract/src/views.ts`
- Modify: `packages/workbench-contract/src/index.ts` (move `viewContent` out; add `'pane'` to `viewContribution.location`), `packages/sdk/src/index.ts`
- Test: `apps/desktop/test/core.test.ts`

**Interfaces (produces):**

```ts
viewContent            // { blocks: Block[] }
viewActionResult       // { message?: string; dialog?: { title; blocks }; close?: true; open?: contributionId }
viewActionInput        // { id; args?: Json; values: Record<string, string | boolean>; selected: Record<string, string[]> }
viewActionRef          // { action: string; row?: { list: string; id: string } }
type ViewBlock, ViewAction, ViewContent, ViewActionResult
```

`ViewAction` = `{ id, label, args?: Json, style?: 'primary'|'secondary'|'danger', confirm?: { title, details: string[], button } }`. Block `id`s, row `id`s and action `id`s match `/^[a-z0-9][a-z0-9._-]{0,63}$/i`.

| Block `type` | Fields |
|---|---|
| `text` | `text` |
| `heading` | `title`, `description?` |
| `status` | `text`, `state: 'on'\|'off'\|'running'\|'attention'\|'failed'` |
| `notice` | `tone: 'info'\|'caution'\|'danger'`, `title`, `text`, `actions?` |
| `loading` | `text` |
| `empty` | `title`, `description?`, `actions?` |
| `list` | `id`, `label`, `selectable?`, `searchable?`, `rows: { id, title, meta?, status?: {text,state}, actions?, selected? }[]` |
| `field` | `id`, `label`, `kind: 'text'\|'textarea'\|'select'\|'switch'\|'segments'`, `value: string\|boolean`, `options?: {value,label}[]`, `changes?` |
| `diff` | `file`, `line?`, `text` |
| `actions` | `actions` |
| `columns` | `main: Block[]`, `side: Block[]` (no `columns` inside) |
| `command` | `commandId`, `label` |

Rules enforced by `superRefine`: at most 40 blocks counting nested; list and field ids unique in one content; row ids unique in their list; action ids unique within one group; `switch` value is boolean, others string; `select` and `segments` need `options` containing `value`; `changes` only on those two kinds; 8 actions a group; 200 rows; diff text at most 61,440 bytes. A change-triggered field sends an action whose id is the field id.

- [ ] **Step 1: Write the failing tests** `view content accepts every block` and `view content refuses nesting, duplicates and oversize content`: one valid fixture with all twelve types parses; each of these fails `safeParse`: unknown type; `columns` inside `columns`; 41 blocks; two fields with id `a`; 201 rows; 9 actions; switch with `value: 'yes'`; select whose value is not an option; a 61,441-byte diff; a block with a `className` key.
- [ ] **Step 2:** Run `pnpm build && pnpm --filter @yokai/desktop test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Write `views.ts` with `z.strictObject` throughout; re-export from `index.ts`. Mirror the types in the SDK and widen `ViewContribution.location` to `'sidebar' | 'main' | 'pane'`. SDK registration becomes:

```ts
type ViewRender = (context: ViewInvocation) => Awaitable<ViewContent>;
interface ViewInvocation extends Invocation { folder?: string }
interface ViewHandlers { render: ViewRender; action(input: ViewActionInput, context: ViewInvocation): Awaitable<ViewActionResult> }
views: { register(id: string, handler: ViewRender | ViewHandlers): void; refresh(id: string): void }
```

- [ ] **Step 4:** Run the same command plus `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extensions): define view building blocks`.

### Task 2: Host, manager and main-side checks

**Files:**
- Create: `apps/desktop/src/extension/screens.ts`
- Modify: `apps/desktop/src/extension/{host,manager,supervisor}.ts`, `apps/desktop/src/shared/{rpc,validation}.ts`, `apps/desktop/src/main/extensions.ts`
- Test: `apps/desktop/test/core.test.ts` (uses `harness`, `fixture`)

**Interfaces:**
- Consumes: Task 1 schemas.
- Produces:

```ts
// manager.ts
view(id: string, options?: { folder?: string; signal?: AbortSignal }): Promise<ViewContent & { revision: number }>
action(id: string, request: ViewActionRequest, options: {
  folder?: string; signal?: AbortSignal; confirm(confirmation: Confirmation): Promise<boolean>;
}): Promise<{ message?: string; close?: true; open?: string; dialog?: { title: string; blocks: ViewBlock[]; revision: number } }>
// constructor gains a fourth argument: viewChanged: (id: string) => void
type ViewActionRequest = { ref: ViewActionRef; dialog: boolean; revision: number; values: Record<string, string | boolean>; selected: Record<string, string[]> }
// rpc.ts
hostRequest  { op: 'view', contribution, folder? } | { op: 'action', contribution, folder?, input: ViewActionInput }
hostMessage  { kind: 'refresh', view: contributionId }
```

`screens.ts` exports `class Screens` with `store(viewId, slot: 'view'|'dialog', content): number` (revision rises only when the JSON differs), `resolve(viewId, request): { input: ViewActionInput; confirmation?: Confirmation }`, and `drop(extensionId)`.

`resolve` rules: revision mismatch → `BUSY` "This screen changed. Try again."; unknown action, row, list or field, a row ticked in a list that is not `selectable`, a value of the wrong type or outside `options` → `INVALID_REQUEST`; over 65,536 bytes of values → `INVALID_REQUEST`. `args` and confirmation text come only from the stored copy. `style: 'danger'` sets `Confirmation.danger`.

- [ ] **Step 1: Write the failing tests**, each with a fixture extension:
  - `a view action returns the handler result and reads stored args`: button `{id:'save', args:{n:1}}`; the handler echoes input as `message`; assert `args` is `{n:1}` and typed `values` arrive; `folder` passed to `view` reaches render.
  - `a cancelled confirmation never reaches the extension`: `confirm` returns false; result is `{}` and the handler's counter stays 0. With true, the handler runs once and `confirm` received the declared title, details and button.
  - `a stale or invented action is refused`: old revision → `BUSY`; unknown id, row, field → `INVALID_REQUEST`; counter stays 0.
  - `function views still work and other views' targets are refused`: a plain function view renders; `action` on it → `NOT_FOUND`; `open` naming another extension's view → `INVALID_OUTPUT`; a 97 KiB render → `INVALID_OUTPUT` with the host still `active`.
  - `refresh is reported for own views only, at most four a second`: a handler calls `refresh(id)` 20 times in a row and once with a foreign id; within 300 ms `viewChanged` fires at most twice and never with the foreign id.
- [ ] **Step 2:** Run the desktop tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Worker: `views` map holds `ViewHandlers`-or-function; parse view content and action results with a 98,304-byte budget; check every `command` block, nested ones too, against own commands and `open` against own views. `refresh` sends the `refresh` message once activated. Manager: throttle per view with a leading call and one trailing call per 250 ms; `disable` and `fail` call `screens.drop`. A `dialog` in a result is stored in the `dialog` slot.
- [ ] **Step 4:** Run the desktop tests and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extensions): run view actions and refreshes`.

### Task 3: IPC and drawing the blocks

**Files:**
- Create: `apps/web/src/features/extension-views/components/{view-screen,view-blocks}.tsx`
- Modify: `packages/workbench-contract/src/index.ts`, `apps/desktop/src/main/{handlers,preload,extensions}.ts`, `apps/web/src/platform/{contracts,desktop-client,browser-client}.ts`, `apps/web/src/features/extension-views/{extension-view-page.tsx,data/view-queries.ts}`, `apps/web/src/app/workbench-root.tsx`, `extensions/example/{yokai.json,src/index.ts}`
- Test: `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces:**
- Consumes: Task 2 `manager.view`, `manager.action`.
- Produces:

```ts
// actions
view:       { args: { id, requestId, scope?: WorkspaceScope }, result: ViewContent & { revision } }
viewAction: { args: { id, requestId, scope?, request: ViewActionRequest }, result: as manager.action }
DesktopApi.onViewChanged(listener: (viewId: string) => void): () => void
// client
views.get(id, { scope?, signal? }); views.act(id, request, { scope?, signal? }); views.subscribe(listener)
// components
<ViewScreen viewId scope? onOpen(viewId: string) />   // query, actions, dialog, everything inside the page or pane
<ViewBlocks blocks screen />
```

Handlers: `folder` = first of `workspaceRoots(scope)`, or undefined when there is no scope or it cannot be read; `confirm` = `confirmOver(window, ...)`. The page passes the scope last shown at Home (`useSessionPreview.getState().lastHome`). The root subscribes once and invalidates `viewKeys.detail(id)`. The browser preview's `act` rejects `FORBIDDEN`.

Drawing: the spec's "Drawn with" column. Keys are the block `id`, else `type` plus index. `columns` is a two-column grid that stacks when narrow (container query, side column 320 px). `diff` parses with `turnPatches` and colours lines as `lineStyle` in `tool-diff.tsx` does; text it cannot parse shows literally in a `pre`.

Example view `example.hello.blocks` (location `sidebar`, title "Blocks"), register `{render, action}`, using every block type: a searchable selectable list of two rows, one field of each kind, a two-line diff, a `Save` action that returns `message: 'Saved <name>, <n> selected'`, a `Details` action that opens a dialog with a field, a danger `Reset` action with `confirm`, and a `Refresh me` action that calls `views.refresh` after 100 ms. `Hello Yokai` stays first in the manifest so existing tests hold.

- [ ] **Step 1: Write the failing Electron test** `an extension view draws blocks and runs actions`: add the example extension, open "Blocks"; assert the heading, both rows, the status text and the diff's added line are visible; type a name, tick a row, activate `Save` by keyboard, see `Saved Ada, 1 selected`; `Reset` opens the confirmation, Cancel leaves the count unchanged; `Details` opens a dialog titled "Details"; at 720 px width the side column sits below the main one and nothing scrolls sideways.
- [ ] **Step 2:** Run `pnpm test:desktop`. Expected: the new test FAILS.
- [ ] **Step 3:** Implement. While an action is pending, its button is disabled and a `Cancel` button shows, as the current page does for commands.
- [ ] **Step 4:** Run `pnpm test:desktop`, `pnpm typecheck`, `pnpm lint`. Expected: PASS. Look at the view in the app in light and dark.
- [ ] **Step 5:** Commit `feat(extensions): draw extension views from blocks`.

### Task 4: Keeping typed input across refreshes

**Files:**
- Create: `apps/web/src/features/extension-views/screen-state.ts`, `screen-state.test.ts`
- Modify: `components/view-screen.tsx`, `apps/web/package.json` (add the test file to `test`), `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces (produces):**

```ts
type ScreenState = { values: Record<string, string | boolean>; ticked: Record<string, string[]>; seen: Record<string, unknown> }
emptyScreen(): ScreenState
receive(state: ScreenState, blocks: ViewBlock[]): ScreenState   // call with each new content
edit(state, fieldId: string, value: string | boolean): ScreenState
tick(state, listId: string, rowId: string, on: boolean): ScreenState
payload(state): { values; selected }
```

A field takes the content's `value` when new or when that value differs from the one last seen; otherwise it keeps what was typed. A row's tick follows `selected` the same way. Gone fields and rows are dropped. The dialog has its own `ScreenState`, emptied when it closes, and is closed when the view is unavailable.

- [ ] **Step 1: Write the failing tests** `typed text survives the same content`, `a new value from the extension replaces it`, `removed rows and fields leave the payload`, `rows start ticked from selected and an untick survives`.
- [ ] **Step 2:** Run `pnpm --filter @yokai/web test`. Expected: FAIL.
- [ ] **Step 3:** Implement and use it in `ViewScreen`. Refetching keeps the old content on screen, never `PageLoading`.
- [ ] **Step 4:** Add to the Electron test: type a note, press `Refresh me`, the note and focus stay; double-clicking `Save` adds one call (the example shows a call count); disabling the extension with a dialog open shows "Extension view unavailable" and no dialog. Run `pnpm --filter @yokai/web test && pnpm test:desktop`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extensions): keep view input across refreshes`.

### Task 5: Right-pane placement and docs

**Files:**
- Modify: `packages/workbench-contract/src/agents.ts` (`workspacePaneTab`, `tabs` max), `apps/web/src/features/sessions/components/home-utility.tsx`, `apps/web/src/features/extension-views/index.ts`, `extensions/example/{yokai.json,src/index.ts}`, `docs/{EXTENSIONS,DESIGN,SECURITY}.md`
- Test: `apps/desktop/test/core.test.ts`, `apps/desktop/test/desktop/extensions.test.ts`

**Interfaces:**
- Consumes: `<ViewScreen>` from Task 3.
- Produces: a pane tab value `view:<viewId>`; `workspacePaneTab` = the existing enum or `z.templateLiteral(['view:', contributionId])`; `tabs` max is `workspacePaneTabs.length + 8`.

Pane views are offered in the **+** menu after the built-in entries, labelled by title with `BlocksIcon`, for both project and thread scopes, not in the browser preview. A tab whose view is not available is hidden, not removed. Search already lists every view; choosing a pane view there opens its page. `onOpen` in a pane opens another pane view as a tab and sends any other view to its page. The example adds `example.hello.side` (location `pane`).

- [ ] **Step 1: Write the failing tests.** Core: `a saved extension pane tab parses` (`view:example.hello.side` accepted, `view:nope` refused). Electron: `an extension adds a right pane tab`: choose it from the **+** menu, see its heading, reload, the tab is still there; disable the extension, the tab is gone and the thread still shows.
- [ ] **Step 2:** Run `pnpm test:desktop`. Expected: FAIL.
- [ ] **Step 3:** Implement. In `EXTENSIONS.md` document blocks, actions, refresh, placement and limits; in `DESIGN.md` add the block-to-component table; in `SECURITY.md` state that view confirmation does not restrain a trusted extension.
- [ ] **Step 4:** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:desktop`. Expected: PASS. Report actual counts.
- [ ] **Step 5:** Commit `feat(extensions): place views in the right pane`.
