# Approval limit and Claude permission modes

Approved on 2026-12-14 from the mock in [`docs/mocks/permission-modes.html`](../../mocks/permission-modes.html).

## Why

Yokai rejects an approval whose details exceed 4,096 characters without telling anyone. The Claude adapter sends a
write's or edit's text twice (in the tool input and in a diff), so files of roughly 2,000 characters fail this way, as do
long plans. Separately, Claude Code's permission modes, including Plan, cannot be chosen from Yokai.

## Goals

- Ordinary writes, edits and plans reach the approval card.
- A request Yokai cannot show in full is still denied, and the thread says so.
- A Claude thread's permission mode can be seen and changed, including before the first message.
- A plan is readable and is answered with **Approve plan** or **Keep planning**.

## Non-goals

- A rich diff view inside the approval card.
- Modes for Codex or Cursor.
- "Always allow" answers, or choosing a follow-on mode when approving a plan.
- Claude's questions, the context meter, attachments and the other adapter features.

## Design

### Approval details

- Do not repeat text that the tool input already holds. A diff is left out only when its new text, and its old text if
  any, appear verbatim in the input. Anything the input does not hold stays.
- The limit rises from 4,096 to 64 KB.
- A request over the limit is denied. The thread shows a notice naming the request, its size and the limit, and that
  nothing was run.
- Approval details remain absent from saved history, as today.
- A pending approval expires after 10 minutes, not 60 seconds.

### Plan approval

- A plan request shows the plan as text, headed **Claude Code has a plan**, with **Approve plan** and **Keep planning**.
- **Approve plan** selects the adapter's one-time option, "manually approve edits", so the mode returns to Manual.
  **Keep planning** selects its reject option. Yokai still never selects an always-allow option.

### Mode control

- A chip next to the model chip, for Claude Code threads and drafts only, listing Manual, Accept edits, Plan and Auto
  as the bridge reports them.
- Bypass permissions is never offered. If the bridge reports it as the current mode, the chip shows it so the user knows,
  and it can be changed to another mode but not chosen again.
- The mode can be set before the first message and changed between turns, and is confirmed by the bridge like a model
  change. A mode the bridge changes on its own (after plan approval) updates the chip.
- The mode is not saved with the thread. A reconnected session shows whatever the bridge reports.

## Approaches

| Choice | Considered | Outcome |
|---|---|---|
| Fix the limit | Stop repeating text, raise the limit, say why a request is denied | Chosen: fixes ordinary use with a small change |
| Fix the limit | Render a structured diff and plan view in the card | Later: nicer to review, much larger |
| Fix the limit | Keep the limit and only report the denial | Rejected: normal edits would still fail |
| Mode control | Its own chip next to the model chip | Chosen: a safety setting stays visible |
| Mode control | Inside the model picker | Rejected: hides it |

## Left to the builder

Names and shapes of contract fields, how the denial notice is carried on a turn, and test fixtures.

## Docs to update

`SECURITY.md` (limit, expiry, denial notice, modes skipping approval), `WORKBENCH.md` (mode chip, plan card),
`AGENTS.md` (mode config option).
