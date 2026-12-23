# Page: one reply, one work line

Status: approved and built. **One work line per turn was changed the same day, at the user’s request:** each run of calls is a line where it happened in the reply. `docs/DESIGN.md` has the current rules. Mock: `docs/mocks/chat-page.html`. The three first directions: `docs/mocks/chat-directions.html`.

## Why
Work lines between pieces of text split a reply up, and its actions and time hide until hover. This reasoning is a proposal: the direction was picked from the mocks without a stated reason.

## Design
- **Your messages** stay bubbles, as today, with attachments above them. A message added during a turn is a bubble marked **Steered**.
- **Reply.** All text, pages and pictures stay where the agent wrote them, in order.
- **Work.** A turn has one work line, after the reply and **Changed files**, in place of one per group of calls. While the turn runs it is the live line, so it stays last when the turn ends. It leaves out the line counts when **Changed files** shows them.
- **The work line's look.** It starts with the icon of the most telling thing the turn did (edit, command, tool, read, folder, search, or a brain when it only thought), then the summary, any failures and a chevron right after the words. A turn with one call shows that call as its line, with nothing around it. Open while it runs, the line says **Working**, because the running call has its own row.
- **Indentation.** What a line opens starts 24 px in, with its icons under that line's words. A group's calls go in 24 px more, and a call's details start under its own words. Reasoning has no icon, so its text starts at the icons' edge. An open work line turns ink, and everything inside it stays quieter.
- **Thread line.** An open work line and an open group each hang a 1 px line in the `thread` color from the middle of their icon, beside everything they opened. It is only drawn, so screen readers rely on the nested lists. A single call's details have no line.
- **Groups.** In the open log, three or more finished calls of one kind in a row become one row: **Read 6 files**, the first two names, **+4 more**, and the total line counts for edits. Open, it lists only names, since the group has said what was done. A call that is running, queued, failed or unconfirmed is never grouped. Reasoning, or a call of another kind, ends a group.
- **Calls.** The icon, the word and the target, then line counts, **Allowed once** or a status, then the chevron. All of it follows the words instead of sitting at the far edge. A file that was only read opens in **Files** when pressed. Details are a quiet fill with no edge, under the words. A diff leaves out the file name its row already shows. A failed or running command still starts open.
- **Actions and time** always have a line of their own under the work line: **Copy reply**, **Fork conversation**, **Retry** on the latest reply, and how long ago it finished. Your message has the same row under its bubble. Both show on hover, focus and touch (changed after the build, at the user’s request). The duration leaves the work line.
- **Widgets are seamless.** In a reply nothing but **Changed files** has an edge, a header bar or a card fill, and content starts and ends on the text's edges. Actions show on hover, keyboard focus and touch screens, without moving anything.
  - Code keeps a quiet fill and nothing else. Its language, **Run in a new terminal**, **Wrap lines** and **Copy code** float over its corner.
  - Diagrams and pictures have no title on screen; screen readers still hear it. A page keeps its title as a small line.
  - Tables keep only the rules between rows.
  - **Changed files** is the one exception: it keeps a `line` outline and an `inset` surface with the field radius, because it is a result to act on. Its title and rows share one inset, nothing inside draws a rule, and **View changes** always shows.
  - A proposed plan is text under a small title, with its buttons at the start.
  - Notices in a reply, and Markdown callouts, are an icon and title in their tone with no fill.
- **Type.** One scale for the whole thread. Size and color step down together, so each level is quieter than the one above it.

  | Level | Size / line | Weight, color | Use |
  |---|---|---|---|
  | Heading 1 | 20 / 28 | 600 ink | `#` in a reply |
  | Heading 2 | 17 / 24 | 600 ink | `##` |
  | Heading 3 | 15 / 24 | 600 ink | `###` |
  | Heading 4 | 14 / 24 | 600 ink | `####` and below, callout, notice and collapsible titles |
  | Reading | 14 / 24 | 400 ink | Your messages, replies, lists, table cells, plans |
  | Label | 13 / 18 | 600 ink | The agent's name, widget titles, table headers |
  | Work | 13 / 20 | 400 muted, targets subtle | The work line, groups, calls, reasoning |
  | Code | 13 / 22 | 400 mono | Code, diffs, output |
  | Fact | 12 / 16 | 400 subtle | Times, durations, the model, a code block's language, **+4 more**, **Allowed once**, **New** |

  Today the first four headings are 15, 15, 14 and 14 px, messages are on 22 px lines and code on 20. 17 px is a new size.
- **Markdown spacing.** 16 px between blocks (12 today); 32 px above a first or second level heading and 24 px above lower ones (24 and 16 today); 8 px below a heading, and 4 px between list items, as today. Task lists use the check icon, key names are 20 px caps, and collapsible sections use the app's chevron.
- Approvals and questions stay cards, because they take the place of the message box. The message box and new threads do not change.

## Touches
`agent-conversation.tsx`, `message-actions.tsx`, `turn-activity.tsx`, `activity-timeline.tsx`, `tool-row.tsx`, `tool-diff.tsx`, `live-status.tsx`, the shared `Card` and `Notice`, the Markdown components and styles, `turn-visuals.tsx`, `turn-images.tsx`, `changed-files.tsx`, `plan-mode.tsx`, the desktop tests that expect several work lines or hidden actions, and `docs/DESIGN.md` and `docs/WORKBENCH.md`. `replyParts` keeps its order; the view gathers its activity parts.

## Watch for
- This replaces the rules in `docs/DESIGN.md` that every boxed thing in a thread is a `Card`, that headings in replies are 15 px, that messages are 14 / 22, that code is 13 / 20 and that meta is 13 px, for the thread only. Markdown looks the same wherever it is shown, so file previews and extension pages follow.
- **Changed files** has both a fill and an outline, which `docs/DESIGN.md` rules out for flat surfaces. It needs a named exception there.
- A page an agent draws gets the chat's background, so its frame does not show.
- Actions that show on hover must stay reachable by keyboard and may cover the end of a long first line of code while they show.
- The end of the thread must still be followed when text arrives above the live line.
- Each group of calls saves whether it is open. The work line uses the turn's own saved state, and a group inside the log uses the saved state of its first call.
- Calls that finish while the log is open keep their rows until it is opened again, so nothing leaves from under the pointer or the keyboard.
- The subagent transcript draws its own call rows and should match.
- **Fork conversation** shows only where the agent can fork, as today.

## Approaches
- **Text stays in place, work gathers in one line** (recommended). Nothing an agent wrote is hidden. The log no longer shows which text came before which call.
- **Text between calls moves to the log.** Shorter, but an answer followed by one more call would be hidden.
- **Prompts as headings that stay at the top.** Turned down in review: your messages should be bubbles.

## Non-goals
Folding earlier turns, an outline of prompts, changes to the message box.
