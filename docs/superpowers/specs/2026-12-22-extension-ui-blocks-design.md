# Extension UI building blocks

Status: waiting for approval. Mock of the target screens: [pr-review.html](../../mocks/pr-review.html).

## Why

Extensions can show only text and command buttons. The pull request screens (create, list, findings, connection status) should come from the GitHub and GitLab extensions, so extensions need enough UI to draw them.

## Goals

- An extension describes a screen as data. Yokai draws it with `@yokai/ui`.
- Screens can take input, run actions, open a dialog and update themselves.
- A view can be a page or a tab in the right pane.
- Existing extensions keep working unchanged.

## Not goals

- No extension HTML, CSS, scripts or components in the window.
- No new way to run agents, store data or reach the network.
- Not covered here: the code host integrations, Create PR, reviews, keeping trust across restarts, and giving `gh` and `glab` an environment. Each needs its own design.

It has failed if a screen needs to name a color or size, if a refresh loses what the person typed, or if the mock's screens cannot be expressed.

## Approaches

1. **Declarative blocks (chosen).** Native look, nothing new runs in the window. Extensions are limited to the blocks offered.
2. **Sandboxed web page.** Any design, but each extension styles itself and needs a second message API for theme, focus and input.
3. **Extension code in the renderer.** Rejected: it breaks the unprivileged renderer rule.

## Design

### Placement

`location` gains `pane`. `sidebar` and `main` behave as today (a sidebar entry that opens a page). `pane` adds the view to the right pane's **+** menu.

A view handler receives `{ signal, folder }`, where `folder` is the first source folder of the open project or thread, or absent.

### Blocks

| Block | Holds | Drawn with |
|---|---|---|
| `text` | Plain text (exists) | Paragraph |
| `heading` | Page title, one line of description | `PageHeading` |
| `status` | Words and a state: on, off, running, attention, failed | `StatusLabel` |
| `notice` | Tone, title, text, actions | `Notice` |
| `loading` | Words | `Loading` |
| `empty` | Title, description, actions | `EmptyState` |
| `list` | Label, rows of id, title, meta, status, actions; optional `selectable` and `searchable` | `PageGroup` and rows, `Checkbox`, `SearchField` |
| `field` | id, label, value, kind: text, textarea, select, switch, segments | `TextField`, `TextareaField`, `Select`, `SwitchRow`, `Segments` |
| `diff` | File name, line, unified diff text | `Card` and the existing diff parser and styles |
| `actions` | Buttons | `Button` |
| `columns` | `main` and `side` block lists; no nesting; stacks when narrow | Layout |
| `command` | Runs a command (exists) | `Button` |

The extension chooses content and state. It cannot choose colors, sizes, icons or class names. Extension views use one icon in navigation.

### Actions

A view registers either a function, as today, or `{ render, action }`. A button or row action has `id`, `label`, optional `args`, `style` (primary, secondary, danger) and `confirm` (title, details, button label). `segments` and `select` fields may set `changes: true` to send an action on change.

`action({ id, args, values, selected }, context)` returns any of:

- `message`: a status line
- `dialog`: `{ title, blocks }`, shown in `Modal`
- `close`: closes the dialog
- `open`: another view of the same extension

The view renders again after every action. Actions are private to their view and do not appear in Search.

`values` holds the fields of the screen the button is on: the dialog's when it is in a dialog. Ids are unique within one view or dialog. A dialog's actions go to the same view.

### Updates

`context.views.refresh(id)` tells Yokai the view changed. Open views render again; closed ones do nothing. This also covers slow work: render a `loading` block, do the work, then refresh. The 5 second limit on one call stays. Refreshes of one view are merged to at most four a second, so a render that asks for another cannot spin.

A refresh keeps what the person typed, ticked, focused and scrolled, matched by block and row `id`. A field is overwritten only when the extension changes its `value`.

### Confirmation

When a button has `confirm`, the main process shows Yokai's own confirmation window before calling the extension. Main keeps the last content it sent for each view and dialog and takes `args` and the confirmation text from that copy, not from the renderer.

The confirmation text is fixed when the content is made, so it cannot show what was typed afterwards.

This is a safeguard for the person, **not a security boundary**. Extensions are trusted code and can write to a service without asking. Yokai cannot enforce approval on them. Writes that must be guaranteed, such as posting a review, need a core-owned call, to be settled in the code host design.

### Limits and errors

- Content: 96 KiB, 40 blocks, 200 rows in a list, 8 actions in a group. A diff is at most 60 KiB.
- Invalid content shows the existing view error with **Try again**. It does not stop the extension.
- Main checks that every action, row and field id sent back exists in the content it holds.
- Typed values are limited to 64 KiB per action.
- If the extension process stops, its view state is gone and the view renders afresh. What the person typed stays in the window.
- No password field. Tokens stay with the existing credential prompt.

## Testing

- Contract: each block parses; unknown blocks, nesting and oversize content are refused.
- Host: action round trip, refresh message, `folder`, plain-function views still work.
- Electron: the example extension gains a view using every block; typing survives a refresh; a confirmed action does nothing when cancelled; narrow window reflow and keyboard focus.

## Calls I made (change any of them)

- `sdkVersion` stays 1, since everything is an addition.
- No Markdown block yet. Add it when findings need it.
- `columns` exists only for the findings screen.
- New blocks are described in `docs/EXTENSIONS.md` and `docs/DESIGN.md`.

## Comes later

Running a review needs a way for an extension to ask an agent for findings. That is part of the review design, not this one.
