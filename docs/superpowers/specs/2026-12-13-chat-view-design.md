# Chat view redesign

Status: draft, waiting for approval.
Mock: [`docs/mocks/chat-view.html`](../../mocks/chat-view.html). Where this document and the mock differ, this document wins; see **Differences from the mock**.

Items marked *(proposed)* are decisions filled in while writing. They have not been agreed.

## Intent

Make an agent conversation easy to follow: what the agent is doing now, what it changed and what it needs from you should be visible without opening nested panels.

## Goals

- Every tool row, thought and detail block starts at the reply's left edge.
- While a turn runs, the current step is in view and earlier steps take one row.
- A pending approval and the running plan stay visible wherever you have scrolled.
- Changed files are listed under the reply.
- Messages can be copied, retried and edited.
- A follow-up can be queued while the agent works (phase 2).

## Non-goals

- New agent capabilities, or changes to what bridges report.
- Rewinding an agent's context. Edit and retry always send a new message.
- A combined review screen for all changes in a turn.
- Changes to the composer's chips or the model picker.

## Anti-goals

- Showing anything the data does not say, such as "Tests passed".
- Approving a command by accident.
- Losing saved disclosure state, keyboard operation, visible focus or screen reader announcements.

## Approaches

| Approach | Trade-off |
|---|---|
| **Change the existing conversation components** *(proposed, chosen)* | Keeps diffs, saved disclosure state and file opening. `turn-activity.tsx` changes a lot and should be split. |
| Write a new timeline beside the old one | Cleaner start, but duplicates that behavior and leaves two versions until the old one is removed. |
| Restyle only | Smallest change, but approvals still scroll away and edits stay buried. |

## Phases

1. **Renderer redesign.** Everything below except queuing. One small contract change, for disclosure state.
2. **Queued follow-up.** Desktop main process and IPC contract. Planned and shipped separately.

## Design

### Tool rows

- A row is: kind icon, verb, target in monospace, chevron, then line counts or status at the far end. A completed call shows no status; screen readers still hear **Completed**.
- The hover and open fill extends 8 px past the text column on each side, so the icon sits exactly on the reply's left edge. Every row uses the same inset, including the earlier-steps row.
- Detail blocks span the text column. Nothing is indented under the row's text.
- A group (**Read 2 files**) opens to its calls on a `panel` fill at the same left edge. The fill, not an indent, shows membership. Each call still opens its own details. *(proposed: the mock shows a plain file list, which would hide per-call status and output)*
- Reasoning and the plan and approval-record headings use the same edge.

| Call | Opens to |
|---|---|
| Edit | The current diff block, with file name, change navigation and **Unified / Split** |
| Command | Command and output in one block, with copy |
| Read | The reported paths |
| Search, listing, other | Input and output as plain text |

A failed or running command starts open and shows its full detail block, replacing today's four-line tail. It returns to closed when it completes, unless you opened or closed it yourself. This needs `detailsOpen` to become an optional boolean: absent means the default, `true` and `false` are your choice. Saved threads stay valid.

### While a turn runs

- A plain **Working for 38s** line replaces the disabled Activity button.
- The newest call, and any other call that is running or failed, stay as rows. The others fold into **4 earlier steps · read 2 files, edited 2**, which opens in place. Its open state is not saved. *(proposed)*
- Reasoning that belongs to folded steps folds with them; the latest reasoning stays visible. *(proposed)*
- When the turn ends, Activity collapses to its summary row as it does now.

### Docked above the composer

One dock at most, in this order of priority:

1. **Approval.** Moves out of the reply. Shows the agent's name, the full operation in a scrolling block with a height limit, **Deny** and **Allow once**. The `data-agent-confirm` attribute stays.
2. **Plan**, only while the turn runs: one line with step number, current step and progress bars. The line names the step in progress, or the next pending one. Click to list every step. After the turn, the plan is in Activity as now.

Approval shortcuts: Cmd or Ctrl+Enter allows and Escape denies **only while focus is inside the approval card**, and the card never takes focus by itself. *(proposed: a shortcut that also worked from the message box could approve a command while you meant to send)*

### Jump to latest

A button appears over the bottom of the transcript when you are more than 64 px from the end, the same threshold that already stops auto-follow. It scrolls to the end and resumes following.

### Changed files

Shown under the reply once a turn has ended, however it ended, when at least one edit call completed. It sits after the reply text and any stopped or error note, with the reply's actions last.

- One row per file: folder in subtle text, file name, lines added and removed. The header gives the file count and totals.
- Counts add up every completed edit to that file, so they are not a net diff. A truncated diff shows no counts and is left out of the totals. *(proposed)*
- A row opens the file in **Files**, through the existing `openFile`.
- Files changed by commands are not listed, because agents do not report them as edits.

### Message actions

Icon buttons, always visible, aligned to the text edge.

| Message | Action | Behavior |
|---|---|---|
| Yours | Copy | Copies the prompt |
| Yours | Edit and resend | Puts the prompt in the message box. An existing draft is kept, with the prompt after it. *(proposed)* |
| Reply | Copy | Copies the reply's Markdown |
| Reply | Retry | Sends the same prompt as a new turn. Latest turn only, disabled while busy. *(proposed)* |

Copy uses `CopyButton` and the existing clipboard action (`copyReplyCode`). Retry needs a `RetryIcon` in `@yokai/ui`.

### Queued follow-up (phase 2)

- While a turn runs, the message box stays enabled. Sending queues one message per thread, shown above the box with a remove button. Sending again replaces it. *(proposed)*
- The main process holds it, so it sends even if you have moved to another thread.
- It sends when the turn completes. If the turn stops, fails or is interrupted, it returns to the draft unsent. It is not saved across restarts. *(proposed)*

## Differences from the mock

- No **Review all** button: there is no screen for it to open.
- No **Tests passed** line.
- Search results open to plain output, with no match count or clickable match list.
- Diffs keep their current header and controls.
- Groups open to call rows, not a plain file list.

## Constraints

- `AGENTS.md`, `docs/DESIGN.md` and `docs/WORKBENCH.md` apply. Use `@yokai/ui` and UI SDK behaviors.
- Narrow windows reflow; the dock must leave the transcript usable at the smallest supported height.
- Build on the uncommitted changes already in the working tree, including `CopyButton`.

## Docs and tests

- `DESIGN.md`: **Activity and tool calls** says details are indented under the row's text, and **Home and threads** puts approvals in the reply. Both change.
- `WORKBENCH.md`: update the Activity, running-turn and approval descriptions, and add message actions, changed files and Jump to latest.
- `apps/desktop/test/desktop.test.ts` expects the disabled **Working for** button and the plan inside Activity. Update it.
- Add tests for: default and chosen disclosure state across a restart, folded steps, approval shortcuts doing nothing from the message box, changed-file totals, retry and edit, and Jump to latest.
- Check the result in the running desktop app at wide and narrow widths.

## Left to the builder

How to split `turn-activity.tsx`, component names, and exact spacing within the shared scale.
