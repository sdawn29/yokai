# Frontend design

This is the design system for Yokai's renderer (`apps/web`) and shared UI package (`packages/ui`). It describes the target design that came out of the December 2026 audit and mock review. [workbench.md](workbench.md) describes how each workbench feature behaves; this file describes how every surface looks. Where the current code differs, **Changes from today** lists the work.

## Principles

- **Flat.** Structure comes from steps of gray, not from borders and shadows. A group is either a fill step or a hairline list, never both, except for `Card`: something in a thread to act on (subagents and changed files) has a 1 px `line` border and a `sidebar` fill, or `inset` for changed files. The composer's status card has the border alone. An approval or a question (`Card dock`) takes the message box's place on its `raised` fill, with no edge and no rules. A card never holds another box, except the tool call card, whose rows open smaller outlined cards. Everything else in a reply is a `Widget`, with no edge and no fill (`docs/mocks/chat-page.html`). Only floating overlays cast a shadow.
- **Translucency only for floating cards.** A card that floats over the chat, such as Summary (no header, 320 px wide, mock `docs/mocks/summary-live.html`), may use a blurred see-through background. It turns solid when the system asks for less transparency.
- **Color means state.** The interface is grayscale. Color appears only to say something: a link in a reply, a status, a warning, a failure, an addition or removal in a diff, an agent's access level, a provider's own mark, or a file's type: files and folders use the Catppuccin icons (`FileTypeIcon`, `FolderTypeIcon`), in the tree, tabs, diffs, changed files and tool rows. The one graph that uses color for identity is the context line in Summary, below.
- **One clear hierarchy.** One page title, then headings, then body text, then metadata. Each level differs in size or weight, never both at once without reason.
- **Shared pieces.** Every surface is built from components in `@yokai/ui`, which wrap UI SDK behaviors. A feature does not restyle a shared component or draw its own copy of one. Every copy action is `CopyButton`: a copy icon with an accessible name, which shows a check, or a warning if copying failed, for two seconds.
- **No ellipses.** UI text never uses `…`, `...` or `⋯`, including menu items that open a dialog and loading messages. Text the user wrote may be marked where it is cut short. The `EllipsisIcon` menu button is an icon, not text.
- **The face speaks for the app, icons speak for things.** The Yokai mark appears where the app itself is loading, waiting or lost (a whole page). A thread's status in the desktop sidebar is an icon. An area inside a page uses a skeleton or an icon tile.
- **Dense, but legible.** Compact rows and controls, a little inset padding everywhere, readable secondary text.

## Layout

The window is a row of three regions on the canvas color:

| Region | Width | Fill | Contents |
|---|---|---|---|
| Left sidebar | 264 px default, resizable (208 to 400) | sidebar | **New thread** and **Search** rows held at the top, each with its keys; the threads scroll below; a bottom bar with the Yokai mark (Home, 16 px on the icon column above it), Tools and Settings. **Sidebar options** sits on the heading of the list it changes (**Projects**, or **Recent**). |
| Workspace | Remaining | canvas | 44 px header with the breadcrumb, the page status and page actions; then the page. |
| Utility pane (Home only) | 288 px default, resizable | canvas | Browser and Files tabs; in Files, the file header, then the preview and the tree. |

- Toolbars and headers are 44 px tall. The breadcrumb names the section and the page, such as **Settings / Projects / Storefront**, with the last part in ink and semibold.
- Every page (`.page-content`) is centred in the workspace with a 32 px inset (16 px when narrow), starts 24 px below the header and is capped at a readable width: 768 px for thread content inside a shared 832 px column, 760 px for detail and settings pages.
- Below 960 px the utility pane stays on the right and opens over the workspace, up to 22rem wide; it never moves under the composer. Narrowing the window past that shuts an open pane, so it covers the conversation only when asked for. On Home the pane starts shut. Mock: `docs/mocks/ux-friction.html` (every A). A left sidebar with no room to dock opens over the workspace too. A hidden sidebar can be peeked at: it floats over the workspace as an overlay with no header of its own. Columns inside the pane, such as a file and its tree, stay side by side at every width, except in Changes: below 576 px its file tree lies over the files, and a phone has a layout of its own.

### On a phone

A paired device below 640 px, and never a narrow desktop window, has a layout of its own (`usePhone`, and `data-phone` on the page; mock in `docs/mocks/phone-rooms.html`). It is the same components with larger tokens: 16 px text and 44 px controls, set in one block at the end of `apps/web/src/app/style.css`.

- **Rooms.** The left sidebar, the page and the right pane are three screens side by side, swiped between or opened with the two buttons in the header. It opens on the page. Something wide, such as a diff or a table, takes the swipe itself.
- **Threads.** The left room on every page but Settings (`phone-threads.tsx`). First the threads that need you, failed, are working or have a new reply, as 60 px Yokai faces with their state in words, up to eight and whatever the filter. Then the project filter, and every other thread by when it was last worked on, pinned first, with the agent and the start of its newest message. A project's folder opens its overview. Search and New thread float at the bottom, and a new thread starts in the project filtered to.
- **Workspace.** The right room of a thread or project (`phone-workspace.tsx`), the desktop's side pane with its views in a dock at the bottom: Changes, Files, Terminal, Subagents and More, which holds Pull requests and new tabs. The header has the way back to the chat, the branch, and nothing else. Files and terminals get a strip of tabs when there is more than one to choose from; terminals always have it. Changes has a layout of its own, described under Changes. The dock hides while the keyboard is up.
- **Settings.** The left room lists every page in filled groups under a large title, with search above and a button back to the app; a search answers there, editable. A page has a back button to the list, its groups are filled, and a switch or short choice stays beside its words.
- **Header.** The Threads button, with a dot when another thread needs you, the thread's name and project, which open its menu, and the Workspace button. They float on the page with no bar. A page with a title of its own shows none here.
- **Island.** One box floats at the bottom of a thread. While an agent works, it says what is happening now, and a tap opens the Summary. An approval or question takes the place of the message, with the Yokai face and 48 px answers. The box grows and shrinks between them. Return starts a new line, and only the button sends.
- **Glass.** The header's buttons, the island, the workspace dock and its commit bar, and the search button are the only translucent surfaces, and the only ones with both a fill and an edge. They are solid when transparency is reduced.
- **Sheets.** On touch, menus, selects, pickers and dialogs rise from the bottom and are dragged away (`presentation="auto"` in the UI SDK). Build them from `@yokai/ui` and they do. A picker's search takes no focus there, as the keyboard would cover the list. Search does take it, in a sheet that keeps its height.

On touch screens key hints are hidden and row actions are always shown. Fields use 16 px text, as iPhone Safari zooms into smaller. Files shows the tree or the file, with a back button. The terminal has a row of 44 px keys: Esc, Tab, Ctrl, which holds for one character, and the arrows. The app is sized to what the on-screen keyboard leaves.

## Color

All colors are tokens in `packages/ui/src/theme.css`, available as Tailwind utilities such as `text-caution` and `bg-caution-soft`. Features use the tokens, never raw values.

### Neutrals

| Token | Value | Use |
|---|---|---|
| `canvas` | `#0f0f0f` | Workspace ground, utility pane, the collapsed header |
| `sidebar` | `#161616` | Rail, left sidebar, grouped panels |
| `panel` | `#1b1b1b` | Overlays |
| `inset` | `#121212` | Fields, code, logs, command output |
| `raised` | `#252525` | Hover, secondary buttons, the user's message |
| `selected` | `#2e2e2e` | Selected row, active tab or segment |
| `line` | `#292929` | Hairlines between rows and around grouped lists |
| `edge` | `#383838` | Overlay edge, slider fill |
| `ink` | `#f2f2f2` | Primary text |
| `muted` | `#b4b4b4` | Secondary text, descriptions |
| `subtle` | `#949494` | Metadata, labels, placeholders, icons at rest |

### Context tones

Each tone has a strong value for text and shapes and a soft tint for the background of status labels and notices.

| Tone | Strong | Soft tint | Means |
|---|---|---|---|
| `positive` | `#9abd9e` | `#9abd9e1f` | Ready, completed, enabled, added lines |
| `caution` | `#d4b483` | `#c9aa7924` | Needs you, approvals, setup left, switching warnings |
| `danger` | `#ee9a93` | `#e8938c24` | Failed, offline, destructive actions, removed lines, field errors |
| `info` | `#93b4dc` | `#8fb3d924` | Running, connecting, in progress, informational notices |
| `violet` | `#bfaee6` | `#bfaee624` | The Accept edits access level |

Rules:

- Pair every tone with a shape and words: ● ready, ◌ running, ▲ needs you, ✕ failed. Color is never the only signal.
- Use the strong value for text and shapes only. Use the soft tint behind a status label or a notice, never as a page or panel fill.
- The primary button is light gray, not a tone. Danger actions use the danger tint, not a solid red block.
- Access levels each have an icon and a color, on the chip and in the menus: Ask ink and a hand, Accept edits violet and a pencil, Auto caution and a bolt, Full access danger and a shield. In the chip's menu the chosen row is filled with its tint and has no tick; in the **+** submenu it has a tick. A menu row is one line; a setting of several values shows the current one at its end and opens the rest to the side.
- Every rounded corner is a squircle except a radio, which stays a circle so one choice never looks like several.
- Provider marks keep their own colors, such as Claude Code's terracotta.
- A file preview's header has one joined editor button on a single raised fill with a hairline between its halves: the left half shows the logo and name of the editor last used (Default for the system editor) and opens the file there; the chevron half opens a menu of Default text editor and each editor found on the computer (VS Code, Cursor, Zed, Windsurf, Sublime Text, Xcode, each with its own app icon), then Show in Finder and Editor settings. Choosing an editor opens the file and saves it as the one the button uses. The line number column has the file's own background and a hairline on its right edge. Mock: `docs/mocks/file-preview-editor-menu.html`.
- A Markdown preview with two or more headings has an outline mini map on its right edge: one 2 px tick per heading (longer for the top levels, subtle, ink for the heading in view), no fill or border. Pointing at it or focusing it opens a floating list of the headings, indented by level, that scrolls the chosen one to the top. Mock: `docs/mocks/markdown-outline.html`.
- Scroll bars float over the content and take no room: the native ones are off (`scrollbar-width: none`) and `overlayScrollbars` draws a 4 px pill in ink at low opacity, only while an area scrolls (about a second, then it fades). Pointing at the pill thickens it to 8 px and brightens it, and it can be dragged. There is no rail or track. An area that scrolls without a bar, such as the tab strip, carries `data-no-scrollbar`. Mock: `docs/mocks/scroll-bars.html`.
- Diffs use positive and danger for added and removed lines; code uses syntax colors only in code blocks, file previews and diff lines, from the Catppuccin Mocha palette. The terminal is the other place: its 16 colors are the same palette, on the canvas, in 13 px monospace with no frame or padding box around it. Its buttons float over the corner as one group, and find takes their place. A match is a `caution` tint, and the current one adds an `ink` border.

## Brand

Yokai are small spirits that live in tools. The brand is one quiet spirit beside your work. Mock: `docs/mocks/brand.html`.

- **Mark.** A squircle face (`#f4f4f4`, 83.5% of the tile) with two upright eyes (`#111111`, 12 × 24 on a 100 grid, 25 apart, 2 units above center). This is the shipped app icon (`apps/desktop/assets/yokai.png`). In light contexts it inverts to a dark face with light eyes. No gradient, no mouth, no circle, no added color.
- **Expressions.** The eyes show state, always with a label beside them: resting, working (looks side to side), needs you (wide), done (arcs), failed (crosses), asleep (lines). Use the resting face except where the app shows that state. The resting face blinks every five seconds and the working face looks around; both stop under reduced motion.
- **Wordmark.** Lowercase `yokai`, system font, weight 600, tight tracking. Lockups: horizontal (mark left, gap of one eye width) and stacked. The wordmark is not used alone unless the mark is already on the page.
- **Color.** The brand has no accent. It uses `canvas`, `ink` and the face and eye values above; tones stay reserved for state.
- **Use.** Empty thread, splash and loading (the working face replaces a spinner), the dock badge and notifications (the needs-you face), README and release banners. Keep one eye width of clear space; minimum 16 px for the mark and 64 px for the lockup.
- **Download page.** `apps/site` is the one place with larger type: headings in Outfit, the wordmark's font, from 32 to 88 px, and a 44 px download button. Colors, radii and voice are the ones here. Mock: `docs/mocks/marketing-site.html`, design A.
- **Voice.** Plain, quiet, honest: say what happened and what to do, no exclamation marks, and call MCP servers trusted code, never safe.

### Color themes

A theme is three values, a **base color**, an **accent color** and a **contrast** from 0 to 100. `createTheme` in `packages/workbench-contract/src/theme.ts` works out every color token from them in OKLCH, so no component names a theme and no palette is written by hand. Mock: `docs/mocks/theme-engine.html` (its Appearance page; the window layout in it is a proposal that is not built).

- **Surfaces** are lightness steps from the base, in its hue. Contrast makes the steps larger. The base is kept dark in a dark theme and light in a light one, because text cannot be read on a middling gray.
- **Text** (`ink`, `muted`, `subtle`) is chosen by its contrast ratio on `raised`, the surface hardest to read on. Text, accent text, tones and code keep at least 4.5:1 on every surface, and button text on the accent, whatever the three values are. `theme.test.ts` checks it.
- **Accent** fills the primary button and switches, and sets four roles: `accent` (selected tab and navigation labels), `link`, `focus` (the keyboard-focus fill) and `focus-line`. An accent with no color, as in Ink, leaves them gray and links `info`. The accent is never used for a status.
- **Tones and code colors** keep their hue in every theme and move in lightness only when a surface needs it. Provider marks and file icons never change.
- **Presets** are pairs of the same three values, one for each mode: Ink (the default; the tables above are its fallback in `theme.css`, and the generated text grays differ from them by a few steps), Ruri, Matcha, Kaki, Sumire and Yoru. A preset shows as chosen when the values match, so changing one makes a theme of your own.
- **Settings, Appearance, Theme** has the mode, the presets, the three values, and a field to copy or paste a theme as text, such as `#15100d,#f0875a,30`. Dark and light mode each have their own, saved as the `themes` preference.
- The renderer sets the tokens on the document in one frame, without fading. What cannot read them, the terminal, diagrams, confirmation page and window background, is given the same theme. `theme.css` holds Ink only, for Storybook and until the app has read the preferences; the loading screen gets its colors from main.

## Typography

The system font stack throughout, with the system monospace stack for code, paths, IDs and commands. A person can choose other fonts and a code size of 12, 14 or 16 px in Settings: use `font-sans`, `font-mono` and the code surfaces' classes, never a font of your own, so that a screen follows.

| Role | Size / line | Weight | Color | Use |
|---|---|---|---|---|
| Title | 20 / 28 | 600 | ink | One per page: the page or entity name |
| Heading | 15 / 22 | 600 | ink | Sections inside a page |
| Message | 14 / 24 | 400 | ink | Your messages and agent replies |
| Body | 14 / 20 | 400 | ink or muted | Rows, controls, descriptions; 600 for the section names above settings cards |
| Meta | 13 / 18 | 400 | muted or subtle | Row descriptions, counts, versions, timestamps |
| Label | 12 / 16 | 600 | subtle | Group labels in sidebars and pages, in sentence case |
| Code | 13 / 20 | 400 mono | ink or muted | Paths, IDs, commands, logs, JSON, the terminal; 13 / 22 in a thread |

A thread steps size and color down together, so each level is quieter than the one above it: headings in Markdown at 20 / 28, 17 / 24, 15 / 24 and 14 / 24 (`#` to `####`, 600), text at 14 / 24, names, widget titles and table headers at 13 / 600 in ink, the work line and its calls at 13 in muted with their targets in subtle, and facts (times, durations, the model, a code block's language, **+4 more**) at 12 / 16 (`text-caption`) in subtle.

- Text is 14 px; messages have more open lines because they are read at length. 15 px and 17 px (`text-heading`) are reserved for headings.
- Group labels are sentence case, not uppercase and tracked.
- Weight carries emphasis within a line; do not enlarge text for emphasis.

## Spacing

Spacing follows a 4 px scale: **4, 8, 12, 16, 24, 32**.

| Step | Use |
|---|---|
| 4 | Gap between an icon and its label in tight spots |
| 8 | Gap between controls, between related lines, row inset from its container |
| 12 | Horizontal padding inside rows and fields; gap between a row's icon, text and status |
| 16 | Padding inside grouped panels; gap between a field's label and the next field |
| 24 | Gap between page sections and between messages in a thread |
| 32 | Page inset from the workspace edges |

Controls are 28 px tall, sidebar rows 30 px, fields 32 px, and the composer's controls 28 px. Rows grow for wrapping text.

Things that stack share a column:

- **Sidebar and pane edges.** The buttons at the end of a toolbar, heading, row or footer all end 8 px from the panel's edge, so their icons form one column. That holds for the sidebar, the side pane's tab row, and the Changes and Files headers. Text and keycaps at a row's end stop 16 px from the edge.
- **Cards.** Text starts 12 px in, and buttons in the header and the footer end 8 px from the edge. When a request does not fit on one line, **Full request** takes a line of its own and the answers stay together.
- **Settings sections.** A name is 8 px above its card, and sections are 24 px apart. A field leaves no empty line for a message it is not showing.
- **Outdented rows.** A row or tile with a hover or selected fill sits 8 px outside its column, so its icon or text, not its fill, meets the column.
- **Pickers.** The search icon, the rail and the footer's icon share one 28 px column, and their labels start right after it.
- **Counts.** Added and removed lines sit 4 px apart everywhere, in the text font, with a true minus sign.

## Radii and depth

| Radius | Use |
|---|---|
| 6 px | Chips, status labels, segments inside a segmented control |
| 10 px | Controls, rows, icon tiles |
| 14 px | Fields, grouped lists, notices, code blocks, menus, selects, hover cards, toasts |
| 18 px | Panels, the message box, message bubbles |
| 22 px | Dialogs and Search |

| Level | Treatment | Use |
|---|---|---|
| 0 · flat | A fill step, no border | Pages, docked panes |
| 1 · grouped | A 1 px `line` hairline around the group and between its rows | Setup steps, recent runs |
| 2 · floating | `panel` fill, `edge` hairline, `shadow-overlay`, backdrop blur | Menus, popovers, dialogs, tooltips, toasts, the model picker |

## Components

Use these from `@yokai/ui`. Each wraps a UI SDK primitive; follow the `ui-sdk` skill and `node_modules/@ui-sdk/react/docs/llms.txt` when building or changing one.

### Button

| Variant | Look | Use |
|---|---|---|
| `primary` | Light gray fill, dark semibold text | The one main action on a screen: **Allow once**, **Run tool**, **Install** |
| `secondary` | `raised` fill, no border | Other actions: **Edit JSON**, **Check again**, **Choose** |
| `ghost` | Text only, `raised` on hover | Low-emphasis and icon actions: **Cancel**, **Guide**, ••• |
| `danger` | Danger tint, danger text | Destructive actions: **Delete thread** |

- At most one primary button per screen.
- A disabled button keeps its shape at reduced opacity and says why beside it, such as *Open Yokai desktop to run tools*.
- `IconButton` is every button that is only an icon: 28 × 28 px with a 16 px icon. Its `label` is its name and its tooltip; `shortcut` adds the key, `danger` the danger tint and `dot` a mark that something waits. `aria-pressed` and `data-open` take the `selected` fill. A feature never sizes its own.
- `PlainButton` is a button that draws itself: a row, a chip, a file named in text. It has no look of its own. No screen uses a bare `<button>`.
- A dialog's buttons sit at the end: **Cancel** (secondary), then the actions, the main one last.

### Icons

Icons are [Lucide](https://lucide.dev/icons/), drawn with a 1.5 px stroke on its 24 px grid and exported by meaning from `packages/ui/src/icons.tsx`. File types and brand marks are the exceptions, as Lucide has neither. Icons are 16 px. Only chevrons and small status shapes are 12 px. One glyph has one meaning: people for subagents, a fork for **Fork conversation**, a branch for Git, a box for **Archive**, a palette for Appearance, layers for New threads, a shield for Permissions, a lock for Data and support.

A button that names an action leads with that action's icon, the same one its menu row and command use: a check for **Commit**, a circling arrow for **Try again**, a bent arrow for **Reset**, a file with a plus and minus for **View changes**. Answers stay words, as an icon adds nothing to them: **Cancel**, **Close**, **Dismiss**, **Save** and the buttons of a confirmation. Every command in Search has an icon. `Segments` options take an `icon` when each choice has a picture of its own, such as the theme's mode and the diff layout; all options have one or none do.

### Fields and choices

- `TextField`, `TextareaField` and `Textarea` use the `inset` fill, 14 px radius and 32 px height. The label sits above in 13 px muted text; a requirement such as *required* or *whole number* follows the label in subtle text.
- An error draws a danger hairline around the field and a danger message under it.
- `SegmentedControl` chooses between two to four options: an `inset` track with the selected segment in `selected` and semibold. It is 28 px tall with no edge.
- `RangeSlider` sets a number on a continuous scale, such as Contrast, with the number beside it.
- `ColorField` is a color as a 28 px swatch and as hex text. The swatch opens a picker with a square for shade and a bar for hue ([mock](../mocks/color-fields.html), design A). Its handles show their color, so keyboard focus there is an `ink` line instead of a fill. The browser's own color, range and other controls are not used.
- `Switch` and `SwitchRow` change settings that apply at once.
- `Select` and `ActionMenu` open floating lists; a control in the composer's row has no chevron. A choice on a filled control, as in Settings, and the dropdowns that sit among plain text in **Changes** show a 12 px `Chevron`.
- `Segments` is the ready-made segmented control for short choices, in words or an icon and words. `SearchField` is 28 px in a sidebar or pane and 32 px on a page (`page`).

### Status label

`StatusLabel` shows a state with a shape and words. Inside lists, headers and page metadata it sits on the tone's soft tint; in dense rows such as tool calls and sidebar rows it is bare text in the tone's color.

| Indicator | Tone | Shape |
|---|---|---|
| `on` | positive | ● |
| `running` | info | ◌ |
| `attention` | caution | ▲ |
| `failed` | danger | ✕ |
| `off` | neutral (muted) | ● |

### Rows and lists

- Sidebar rows are 30 px, inset 8 px, with `raised` on hover and selection. A row's status sits at its end, except in a thread row, which leads with it.
- A grouped list (level 1) has rows of 12 px horizontal padding with a leading icon or provider tile, a name with a 12 px description underneath, then status, a control and a chevron when the row opens a page.
- `PageGroup` labels a group with the 11 px label style and an optional action.
- Metadata stays in the row it describes.

### Notices

`Notice` is the one way to say that something failed or needs care: a tone shape, the words and what to do next. Its place decides its form:

| Form | Look | Place |
|---|---|---|
| `block` | Soft tint, 14 px radius, semibold title in the tone's color, body in ink, actions below | In the flow of a page, pane or dialog |
| `text` | No fill: the icon and semibold title in the tone's color, body in ink on the text's lines | In a reply |
| `strip` | Soft tint edge to edge, one line, actions at the end | Under a header, about the whole page or pane |
| `line` | A 12 px shape and tone text, no fill | Under the field, row or control it is about |

Danger is announced as an alert, other tones as a status. Never write a bare `role="alert"` paragraph. A fault that affects the whole app is said once, in a strip; the parts it empties only say **Not available**.

An approval is not a tinted notice. It is the message box's own `raised` fill, where only the ▲ and the warnings are caution, so the color points at the risk. The request sits straight in the card, with no rule and no inner box. **Allow once** is the primary action, **Deny** is ghost, and **Allow all edits**, where offered, is secondary. Each key hint sits with its button, brightens while the card has focus and is left out where the card is narrow. A plan is not an approval: it has the blue `ListChecksIcon`, no caution, and opens above the message, which starts or revises it. Mock: `docs/mocks/composer-stop.html` (B1).

### Empty state

`EmptyState` shows a 32 px icon tile, a 15 px heading with no final period, one line explaining why the area is empty and one recovery action, centred in the area it fills. A whole page that cannot be shown uses `PageUnavailable`: the same layout with the Yokai mark in place of the tile. The right sidebar with no tabs open offers several actions instead of one: a compact row per tab under the heading. An empty group keeps its hairline box with one muted sentence in it.

### Loading

`Loading` takes the size of what is missing: `area` (words and three quiet bars) for a pane or group, `line` (`Spinner` and words) for a list, row or control. A whole page uses `PageLoading`, the working face with one line. The words are **Loading** and the thing.

While Yokai starts, the window has one loading screen: the working face at 64 px over the wordmark, centred on the canvas. It is part of `index.html`, so it is drawn before any script runs, and `endStartup` fades it in 160 ms once the first page is there. It never holds the app back. **Opening your threads** appears under it after two seconds, in room kept for it. The desktop draws it in the saved theme and motion choice, and a paired device in Ink, light or dark as the device is. Mock: `docs/mocks/startup.html`, design A.

### Overlays

`Modal`, `ActionMenu`, `Select`, `CommandMenu`, `HoverCard`, `Tooltip` and the `GroupedPicker` share the level 2 surface. Popups scale in from their trigger and skip the motion when reduced motion is requested.

`ConfirmDialog` asks before something that is hard to undo: a title, what agreeing does, **Cancel** and one button named for the action. It is an alert dialog, so focus starts on Cancel, a press outside does not close it, and on a phone it stays a centred panel instead of a sheet. A question about several files lists them as checkbox rows of 30 px, with a caution in words beside the name and what happens at the end (mock `docs/mocks/undo-turn.html`, design A). `Modal` is for forms and for questions with more than two answers. A form with several parts uses its `sections` layout: 576 px, a title, a body that scrolls, and a footer that stays, with a reason beside a disabled main button. Its parts read like settings: a name, a quiet description and a control at the end, under hairlines, and a field appears only once **Add** is pressed. Mock: `docs/mocks/new-project.html`.

### Activity and tool calls

Work shows where it happened: each run of calls and reasoning between two pieces of a reply is one line, closed until you open it. While the turn runs, the line the reply ends in is led by the Yokai mark and names the newest running call (**Run** with its command, **Read** with its file), or says **Thinking**, with the edits' line counts and the elapsed time at its end. An earlier line does the same only while a call in it still runs. When a reply ends in text that has paused, **Thinking** stands under it. Open, the line says **Working**, as the running call has a row. Once the reply goes on or the turn ends, the line says what was done, such as *Edited 2 files, ran 1 command, read sample.test.ts*, with the most telling thing first (changes, commands, tools, subagents, pages, browser, web, then looking around) and its icon in front. It names a lone file, says at most three things, and ends with how many calls failed or ended unconfirmed. **Changed files** has the line counts by then. A line with one call is that call's row. Work without tools says what it did instead: the answer to an approval (**Denied: Run rm -rf dist**) or how many there were, **Planned 4 steps** or **Completed 2 of 4 plan steps**, **Thought for 24s** or **Thought briefly**. While an approval or question waits, the thread shows nothing live and the call it is about shows only in its card. Mocks: `docs/mocks/chat-page.html`, `docs/mocks/tool-context.html` (C · Card below).

The turn's plan, the approvals no call accounts for and the count of calls it let go belong to its first line.

Open, a line turns ink and shows an accordion card 4 px under it, as wide as the reply: a 1 px `line` border, the field radius, no fill, and rows edge to edge with hairlines between them. The plan comes first, then every call with the reasoning between the calls it followed. Each call is a 30 px row that reads the same for every agent: icon, what was done (**Read**, **Searched for**, **Opened**, **Used**), to what in ink (monospace for files, commands, patterns and addresses), then quietly where (**in src**, **from Jira**), the first thing a tool was given, and what came back (**2 matches**, a command’s last line). A command the agent described leads with that description. The place gives way first in a narrow window. After these come line counts for edits (+ in positive, − in danger), a bare status unless it completed, and a chevron when it has details. What came back, the counts, the status and the chevron sit at the row's end, and a row without a chevron keeps its place, so they form one column. A line with one call has no card, and there they follow the words. Screen readers hear **Completed**. A failed call also turns its icon to danger, and its status is the reason when there is one (**spawn pnpm ENOENT**). A call the agent only titled shows that title beside a wrench. Reasoning has no icon, so it starts at the icons' edge. A file that was only read opens in **Files**. The answer to an approval shows on its call when both carry the same command; any other keeps a row of its own at the end. A failed or running command starts open until you close it.

Finished calls in a row with one purpose are one row, unless they are all the line has, since it has said so. Reads, searches and listings fold together from two calls (**Read 6 files, searched once**); changes, commands, tools and the rest from three. The row has the first two names, **+4 more** and the edits' total. Open, it lists each call in full in an outlined card of its own, with the control radius, starting at the row's icon. A call that runs, waits, failed or is unconfirmed is never in a group, and reasoning ends one. Calls that finish while the log is open keep their rows until it is opened again, so nothing leaves from under the pointer.

Details are a card too, starting at the row's icon with the same gap at both sides: a `line` border, the control radius and a light fill, which sets output apart from a list of calls:

- **Diff:** a header with the folder, the change count, previous and next, **Unified / Split** and **Open file**. The file name shows only when a call changed several. Unified has one line-number column with the + or − beside the number; added and removed lines take a light positive or danger tint, and the code stays in ink. Unchanged runs collapse to a **⋯ unchanged lines** row. There are no visible column headings.
- **Command:** the command after `$` with the copy icon at its end, then its output below a hairline. The row, not the block, carries the outcome.

### Trust question

The confirmation that trusts a folder says what agreeing would run instead of one warning for all. In order: the title, the path beside a folder icon, one line on why it is asked now, then a `PageGroup` for each source with rows in a `ui-list`: icon, what it is, when it runs, and its file in monospace. What the current action can run is the first group, and its first row starts open on the commands. A file that could not be read is a caution `Notice` line. What trust covers closes it in subtle text. The question scrolls under its buttons, and **Cancel** has the focus. Words stay factual: a folder is never called safe, and rows say *can run*. Mock: `docs/mocks/trust-dialog.html`.

## Surfaces

### Home and threads

- The sidebar lists **Pinned**, then **Projects** with **No project** last, or everything under **Recent** (mock `docs/mocks/sidebar-redesign.html`). **Archived** is a disclosure at the end. In a project, threads that need you come first, then failed, new replies, working and finished, each newest first. Three finished threads show; the rest are behind **Show N more**. A thread with a status, or the open one, is always listed.
- A thread row is one 30 px line: a single 16 px status mark and the name (**Offline** or **Moved** at its end, with a laptop before it for a paired Mac). No age is shown. Each status has its own shape: a question mark in caution (needs you), a cross in danger (failed), a message in positive (new reply) and the spinner in info (working). A finished thread has none, and its space stays empty so names line up. Nothing else about the state is in the row: hovering shows its menu and a card with the full name, the state in words and what is happening, the agent, project, plan step, branch and line counts. A closed project shows its most urgent status in place of its folder, and its thread count.
- A thread that opened pull requests ends with one `PullRequestIcon` and their number. This is the one place where color stands alone: danger for a failed check, positive for ready to merge, info for running checks, gray for the rest. The words are in its name for screen readers and in its list, which opens only from the icon, has no heading and gives each request its state. The menu button moves beside the icon. Mock: `docs/mocks/pull-request-status.html` (S2).
- The header shows the breadcrumb (project, thread), the turn's status label while it runs, and **Thread actions** (•••).
- The user's message is a right-aligned `raised` bubble, at most 80% wide. The agent's reply uses the full 768 px column.
- Failures appear as notices in the reply, above the text that follows them.
- A pending approval or question takes the place of the message box, at the same edges and with **Stop** in its header, so there is one place to act. It takes the focus the box had, and never the focus of anything else. The draft waits underneath, which the card says with **Draft kept**, and comes back with its focus. While a turn runs without one, the plan, running subagents and a queued message share the composer's status card.
- The agent, its mark and its model are named on the first reply and again only where either changes. Turns are 32 px apart and parts of a turn 16 px. The actions and relative time of your message sit under its bubble, in the space before the reply. A finished reply has a line of its own under its work with copy, fork, **Retry** on the latest and its relative time. The latest reply's line always shows. The others show on hover or focus and always on touch, and keep their height, so nothing moves.
- The thread's header says **Needs you** or **Working** as a tinted status.
- A pending question docks in the same place, on the same fill and grid: the question as its headline, one option per row with its number key at the end, then the answers. It takes the focus and drops early keys as an approval does.

### Replies

Agent replies are Markdown laid out as a document, with 16 px between blocks, 32 px above first and second level headings, 24 px above lower ones and 8 px below each. Code, diagrams, pages, pictures and plans are a `Widget`: they start and end on the text's edges, and their icon buttons (**Run in a new terminal**, **Wrap lines**, copy, expand) show while the widget is pointed at or holds keyboard focus, and always on touch. Without a title the buttons float over the corner, and a diagram leaves room for them above itself; a page and a plan keep a small title. A tall page is cut at 480 px under a fade with **Show full page**, which opens it in place; **Show less** sits below it. A page being written is a skeleton reading **Writing page**, and a picture seen before loads in a box of its own size (`docs/mocks/page-states.html`). Code has a 3% ink fill and its language beside its buttons. A `ViewToggle` switches a diagram or page between code and preview. Tables have rules between rows and nothing else; their words and file names are never split, so a wide table scrolls sideways. Only a link shown as its whole address wraps, at 320 px. Callouts are an icon and word in `info`, or `caution` for a warning; a plain quote keeps its side line. Tasks show a check or an empty squircle, and a collapsible section the app's chevron. Inline code has a light ink tint. Links are `info` and underline on hover: the one use of a tone that is not a state.

### Composer

- **Above, box, row.** The message box is a `raised` fill with an 18 px radius and no hairline. It holds only **+**, the message with its attachments, and **Send**. Above it sit the status card, with a 1 px `line` edge and no fill, when there is something to say and, before the first message, outlined buttons for where the thread will run. Under the box is one row of quiet controls that never wraps. An empty box is one 44 px line. Text that needs more than the line beside the buttons takes the whole width, and the buttons drop to a row of their own; the choice is made by measuring against that one line in both shapes, so it never flickers. Past 8 lines **Expand message** opens the field to 60% of the window. The text fades at whichever end more follows. On a phone one glass panel holds all of it. Mocks: `docs/mocks/composer-input.html` (Choices) and `docs/mocks/composer-stop.html` (B1).
- **Composer grid.** Every line of the box, the status card and a docked card starts 8 px in with a 28 px cell, which centers its icon 22 px from the edge, then 4 px, then its words at 40 px. Buttons end 8 px from the right edge. Text of several lines starts at 16 px. Titles, messages, plans and buttons are 14 px; code and quiet words are 13 px.
- **Attachments.** In the box, pictures and files are tiles 56 px high, with the remove button in the same corner, shown on hover, on focus and always on touch. Errors have `CircleXIcon` in `danger` and where they are from, a running dev server's output has `ServerIcon`, terminal output has `TerminalIcon`, or `CircleXIcon` in `danger` after a failure, and its command in mono, and pressing the tile opens their text. Sent terminal output is a `raised` block over the bubble with a header row and its last four lines, which opens in place.
- **Status card.** Everything the composer has to say is one `Fact`, and only the most pressing shows, in this order: failure, caution, connecting, an undo, prompt history, queued message, plan, subagents, information. An MCP server waiting for a sign in is a caution with **Sign in** (mock `docs/mocks/mcp-sign-in.html`, design A). The rest are one press behind **N more**. Open, a heading counts the messages and holds the button that shuts them, over one row each with a hairline between. Failures and cautions are read whole; your own words and the agent's are cut to one line while shut. A fact has a 16 px glyph, its text and at most a few 24 px actions: one stands beside the first line of the words, and two or more go under them, so the words keep the width. The edge stays gray, and only the glyph has the tone. A plan reads **Step 2 of 3** with its step and a 64 px line of progress; open, it reads **Plan**, **1 of 3 done**, over its steps in the card's own columns, with the current one in medium ink. A long plan scrolls under its heading and opens on the current step. On a phone the glass panel is the edge. Mock: `docs/mocks/composer-notices.html` (design A). New messages to the person above the box are facts, never another strip.
- **Control row.** From the start: access, an info-toned **Plan** or **Q&A** chip while that mode is on, and where a started thread runs. **+** in the box has **Attach files** and **Plan mode**. At the end: the context circle once the agent has reported any, then the model with its effort. They are quiet 28 px controls (`ui-chip`) with no outline. Only what differs from the default takes words: access is a glyph at **Ask** and named at every other level. From 90% of the length limit the row counts what is left, or over, beside the model. The row hides with the box while a request waits.
- **What is used.** The circle is a 28 px `IconButton` with a 16 px ring that shows the context used: it starts empty and fills. Its popover, **Usage**, and the Summary card count up the same way, and every percentage says **used**. Tones: amber from 80%, red from 95%. Mock: `docs/mocks/plan-limits.html`.
- **Context line.** An 8 px line of the whole window with 2 px gaps and a 3 px least width for each part. Parts keep one fixed order and color (`--part-*` in the app's stylesheet), chosen so neighbors stay apart for color-blind readers in both modes; three of the light ones are under 3:1 against the card, so the named rows under the line are part of it. **Other**, what is kept for compaction and what is free are grays. Do not use these colors anywhere else.
- **Send and Stop.** Send is a 28 px button at the end of the message box that turns white when there is something to send. It shows the return key, or an arrow where Return starts a new line: on a phone, and with another Send shortcut. While a turn runs, **Stop**, a solid 12 px danger square with no fill of its own, takes its place and turns into a spinner until the turn has ended, and once there is something to send a **Steer** or **Queue** button beside it says what pressing Enter will do.
- **Where it runs.** Before the first message, a button for each choice sits above the box (`WhereChoices`): the project, **Local**, **New worktree** or the paired Mac, and the branch. Each opens its own list and choosing closes it. A project with one folder goes straight to its branches. With several folders the button reads **main** and **3 folders**, or only **3 folders** when their branches differ, and lists the folders; switching one goes back to that list for the next. For a new worktree one folder needs no branch button, while several still list which are copied and which are **Edited in place**. With no project, the place shows only when there is a paired Mac. After the first message it is one quiet button in the row (`WherePicker`), because the header names the project: the branch, the worktree or the Mac, with a panel of where it runs and its folders. That panel says why a branch cannot be switched. A worktree has its own glyph (`WorktreeIcon`), not the add-folder one.
- **Narrow.** The control row stays on one line. Under 28 rem the model's effort goes and names are cut; under 24 rem access and other chips keep only their glyphs, and full names stay in the tooltips and accessible names. On a phone the branch is in the Workspace header.
- **Paired Macs.** A thread on a paired Mac has a laptop glyph in its row (and **Offline** while away) and no summary or Pull requests tab. Its Terminal tabs are shells on the other Mac, and its Files and Changes tabs read it, with no **Open in editor** and no **Open pull request**. The status card says why nothing can be sent: connecting or reconnecting, offline, no longer allowed, or signed out. A project missing there offers **Clone to (name)**, which opens a dialog naming the folder and address. A thread at rest moves from its menu (**Continue on (name)**), and a remote one also from **Continue on Local** in the status card; the dialog says how many uncommitted files go and that the original becomes read-only. The original reads **Moved** in its row, and its composer is only the line that says where it went. **Add machine** has `Segments` for **Pairing link** and **Over SSH**; an SSH setup has a dialog of its own with one `Loading` line per step, and on failure a `Notice` with what the other Mac said, **Close** and **Try again**. Mock: `docs/mocks/machines.html`.
- **Project folders.** The project page lists them as one hairline group under **Folders**, with **Add folders** as an icon button beside the label. A row has the folder's glyph (open for the primary one), its name, **Primary**, where it is, its Git facts and a menu.
- The model button opens the model picker described in [workbench.md](workbench.md): a search field, one list with a heading per agent, then a row for each setting of the chosen model and **Add providers**, under rules. Only the list scrolls, and it fades at an end with more beyond it. Ticks lead the rows, under the agents' logos. A setting's row names its value in muted text and opens a submenu ([mock](../mocks/model-menu.html), design B). `EffortIcon` is a gauge and `ContextIcon` an open book.
- **Shortcut hints.** Every shortcut shown beside an option, in a menu, tooltip, search field, the `/` menu, Search or the send hint, is `Keycaps` from `@yokai/ui`: one 20 px cap per key on the `raised` fill with a 6 px radius, decorative and hidden from assistive technology (the control keeps `aria-keyshortcuts`). macOS shows one cap per modifier symbol and key; other platforms one per word, with no plus signs. Settings / Shortcuts uses the 24 px size, a search field, a selected-fill row while recording, and the same caps for fixed shortcuts. Mock: `docs/mocks/shortcuts-page.html`.
- **Action menus.** Every `ActionMenu` row has the same columns: 16 px icon, label, a muted current value on a row with choices, keycaps, then a 16 px slot for a tick or chevron, which plain rows keep empty so keycaps end in one place. Rows are 28 px with 8 px padding and gap. Mock: `docs/mocks/sidebar-options.html`.
- **Prompt history.** Up in an empty field recalls the thread's last prompt, and each further Up goes one older; Down goes back, and past the newest it empties the field. Once the recalled text is edited, Up and Down act normally again. The status card reads `History 2 of 8`. Mock: `docs/mocks/prompt-history.html` (option A).

### Files

The utility pane's tab row holds **Browser** and **Files** as a segmented choice. The tree uses 28 px rows with 4 px of padding around the tree, indented 8 px per level, with a changed file's marker at the end (M and A in positive, D in danger, U and ? in caution; the letter is decorative and hidden from assistive technology, so a file's accessible name stays its name). Mock: `docs/mocks/file-tree.html`. The preview below has its own header (file name, then folder in subtle text) and monospace lines with numbers; a highlighted line uses the positive tint.

A web page ([mock](../mocks/browser.html), design A) has a 40 px row with Back, Forward, Reload and the address, whose icon says where the page is (`LaptopIcon` this Mac, `LockIcon` https, `GlobeIcon` the rest). Then come the page's errors, `PickElementIcon`, the dev server and the page's options ([mock](../mocks/dev-server.html)). `ServerIcon` is the dev server and nothing else: plain while stopped, `positive` with its port while running, a spinner with **Starting**, and `CircleXIcon` with **Failed**, so color never stands alone. In a pane under 256 px it drops its words to keep the buttons on one line, and a failure is `ServerIcon` with a danger dot. The errors are `CircleXIcon` with their count, both `danger`, only while there are any; they open a 320 px popover of rows with hairlines between them ([mock](../mocks/page-errors.html), design A). The page's size is a submenu of the options (`FitWidthIcon`, `PhoneIcon`, `TabletIcon`, `WindowIcon`; the frame is from [an earlier mock](../mocks/browser-sizes.html)). Below 384 px the address takes a line of its own under the buttons. A page with a size is centered on `inset`. While you pick, a 36 px strip says so with **Cancel**, and the element becomes a tile in the message with its name over its selector. While an agent has the page, a 36 px strip under it holds its logo, its step and **Take over**. A tab is named for its page, with a spinner while it loads or an agent works. The agent's pointer is a dark rounded arrow with a light edge and the bare logo at its lower right. While a page is open, menus and dialogs are solid instead of translucent, as a page's own colors would show through.

### Changes

On the desktop it is one layout at every width; it reflows with the pane's own width and has no docked or full-view variant. A paired phone has its own, below. Mocks: `docs/mocks/changes-redesign.html` and `docs/mocks/changes-mobile.html`.

- **Heading.** Two tiers in one. Above, what changed: include all (when committing), expand or collapse all, the source dropdown (**Uncommitted**, **Last turn**, **Commits**) and facts: line totals, conflicts, unread, file count and how many are edited, new or deleted, or how many commits. Below, where it goes: folder (with several repositories), branch, behind or **Up to date** (with **to push** only in **Uncommitted**; **Last turn** and **Commits** do not mark unpushed work), **Agent working**, the last commit's age and the upstream. Each tier is one line at every width: a fact with no room drops out whole, the least telling first, a long branch is cut, the next step loses its detail under 20 rem, and it never moves to a line of its own. With several folders, **Uncommitted** keeps only the top tier, and each folder's row below it carries its own checkbox, name, line counts, branch, next step and Git menu, on one line at every width and staying above its files while they scroll. Under 32 rem the branch is only its glyph and the next step loses its detail (**Commit 3 files** is **Commit**); under 28 rem the next step is only its icon, with its name in the tooltip; under 24 rem the line counts go. A long folder name is cut.
- **Controls.** The three-dot menu (**Side by side**, **Wrap long lines**, **Collapse all**, **Mark all read**, **Refresh changes**) and the file tree toggle. The next step is the one primary button (**Commit 3 files**, **Push**, **Pull**, **Open pull request**, **Continue**), and the chevron beside it opens **Git actions**, a menu that names every other one. A paired phone keeps them as icon buttons in its bar. Mock: `docs/mocks/ux-friction.html` (Changes header, A).
- **Commit.** The button opens the message field under the heading, with **Cancel** and **Commit**.
- **Merge.** In a worktree, **Compared with main** joins the source dropdown and **Merge into main** is the next step (`MergeIcon`, used for merging and merged requests only). It opens a form where the commit message does: `Segments` for **Keep commits** or **Squash**, the message when squashing, a `SwitchRow` for removing the worktree, **Cancel** and **Merge**. The branch line reads **3 ahead of main**, then **Merged into main**. A removed worktree leaves an `EmptyState` with **Restore worktree**. Its questions list facts in a hairline group, one icon each. Mock: `docs/mocks/worktree-finish.html`.
- **Files.** An accordion. Each row is a sticky 36 px header: include checkbox, chevron, icon, name, folder, **Unread**, **New** or **Deleted**, line counts and a menu, opening to the diff. Narrow rows drop the folder and the words. The first file starts open, and opening a file reads it. Commits are an accordion of the same kind, holding their files, listed only under **Commits**; the other sources show an empty state when they have no files.
- **File tree.** A column on the right, shown by default from 576 px of pane width, 288 px wide until its divider is dragged (200 px to half the pane); dragging past the narrowest hides it. Narrower, it lies over the files and closes once one is chosen. It has its own filter.

On a phone (below 640 px, served to a paired device):

- **Header.** The island keeps the branch; the right button is the three-dot menu (**Expand all** or **Collapse all**, **Mark all read**, **Refresh changes**). **Uncommitted**, **Last turn** and **Commits** are segments across the whole width. Under them: include all, the file count, totals, unread, the state of the branch, and the file tree button.
- **Rows.** Two lines: the name over the folder, the line counts over **Unread** and **New** or **Deleted**. Diffs are unified and wrapped; there is no layout switch.
- **Actions.** A bar floats over the dock with the Git icon buttons and the next step, in thumb's reach.
- **Sheets.** The file tree, the merge form and the commit message open as sheets, the latter with **Commit** and **Commit and push**.

### MCP servers

[Mock](../mocks/mcp-tools.html), design A. Settings → Tools uses compact rows with scope selectors and an inline server editor. Keep server names, status, action buttons and switches visible at narrow widths.

### Settings

Mock: `docs/mocks/settings-redesign.html`, design C.

- Settings has its own sidebar: **Back to app**, a settings search, and pages in groups; **Providers** is under Agents.
- A page is one column of sections, 24 px apart. A section's name, note and action stand above its card (`SettingSection` and `SettingRows` in `rows.tsx`). The card is a 1 px outline with a 10 px squircle and no fill. Its rows run edge to edge with 16 px insets and a hairline between them. A text area fills its card, so the card is the field's edge.
- A row's first line is 28 px, the height of a control, so the section's name, the row's name and its control share one line. The description goes under the name, and only when it adds something. Controls share the right edge.
- A changed value has a reset icon button beside its name, so no control moves when a value changes.
- What cannot be undone sits in its own section at the end of **Data and support**.
- On a phone each section's rows are one filled group.
- **Providers** is one card of rows that open in place, one at a time. The open one is in the address. The page header counts the ready providers. **Updates** follows, with the **Notify me about updates** switch, when versions were checked and **Check for updates**.
- The rows are **Agents** and, while they are offered, a second card of **Local models**. Each has the provider mark, the name, one line about it, a bare status label and a chevron that turns when open, at least 48 px tall.
- An open provider shows its rows in an outlined card of their own, with a 6 px radius. When something stands between the provider and a thread, the first row says so with a single primary action: **Install**, **Sign in**, **Get model** or **Open download page**. **Offer in new threads**, then **Version** or **Install command**, then **Executable** or **Connection**, follow. Progress is text, never a bar.
- **Data and support** starts with **Version**: the running version, its update's state in words, and the one action that state has. A newer Yokai puts an info chip beside its name in the bottom bar: **Update**, a percentage, then **Restart**. The chip opens a dialog with the release notes that follows the update to its end (mock `docs/mocks/app-updates.html`, design B). A power sign means restarting Yokai.
- Waiting updates put a dot on **Settings** in the bottom bar, and a tinted count beside **Providers** in Settings. The count opens a dialog that lists each version change and command, with **Later** and **Update** or **Update all**.

### Search

Search opens as a level 2 overlay up to 40 rem wide. The field and Escape button sit above compact category filters that wrap to two rows on narrow windows. Only the grouped results scroll. Each row has an icon and title, with the project, time, status or shortcut alongside it. Message matches show a snippet beneath the title. Keep the pin action, navigation hints and current Enter action in the footer.

## Motion

Use the shared ease-out curve. Press feedback takes 120 ms, switches and model changes take 140–150 ms, and newly sent messages rise 5 px over 180 ms. Preserve the hit area when animating attachment previews. Keep keyboard focus, typing and divider tracking immediate. Respect reduced motion on the first render and when preferences change.

Use the shared motion durations in the UI theme. Hover feedback takes 80 ms, small controls 120 ms, selections 160 ms, layout changes 220 ms and the initial composer move 280 ms. A changed file can hold a highlight that fades over 600 ms. Keep the native title bar stationary when changing the workspace width. Focus and selection take effect immediately, even when a highlight is moving.

The spirit scans on reads, and moves in short steps on edits. A running command moves its progress ring while the eyes rest. Completion gets one nod. Never replay the completion reaction on opening history. Use the operating system and the Appearance setting to decide when to skip motion.

A draft starts near the middle of the workspace. On successful creation the composer moves to the bottom over 280 ms. Opening history skips that movement. The spirit blinks while waiting for input and briefly reacts to completion or failure. The status text carries the meaning.

Panels move for a pointer and change at once from the keyboard. The right sidebar slides 24 px and fades over 220 ms, both ways, while the chat glides to its new width; opening another thread or leaving full view never slides it. What floats over the chat leaves as it came, and quicker: Summary and **Jump to latest** fade out in 120 ms. A part of the Summary that arrives while it is open grows into place, and its state word fades to the next. Mock: `docs/mocks/motion.html`.

A project folds over 180 ms and the rows below travel with it. The highlight in `Segments` slides to the choice over 160 ms, as in the side pane's tabs, except while the theme changes. A thread's status mark scales in from 85% over 150 ms when it starts to need you, fails or has a new reply, and never when a list opens. The Send and Stop icons do the same as they trade places.

These stay still: Search, switching threads, tabs and pages, opening a file in Changes, and any count, usage figure or diff.

Command results stack at the bottom right and stay until dismissed. The stack moves over 220 ms. A running command offers Cancel until it settles.

## Accessibility and interaction

- Text meets 4.5:1 against its background, including 12 px labels and text on soft tints.
- Keyboard focus is a flat fill one step past selected (`--color-edge`) with no ring or outline, so a focused row that is also selected still reads. Primary and danger buttons and checked switches take their hover fill. With increased contrast it adds a 2 px ink inset outline, and in forced colors the system highlight. The conversation is too big to fill: it has `ui-focus-area`, which shows the 1 px line fields have, and only when Tab reached it. See `docs/mocks/keyboard-focus.html`.
- Every icon-only control has an accessible name. Status is never conveyed by color alone.
- Real buttons, links and inputs only; no click handlers on generic elements.
- Streaming text fades in word by word over 320 ms at an even pace, and the view glides after it instead of jumping a line.
- Respect reduced motion: no scale-in, no shimmer, no streaming fade or pacing.
- Check new surfaces at full width and below 960 px, with both sidebars open and closed, with long labels and in empty and error states.

## Changes from today

The audit's changes are all in the code as of December 2026:

1. **Type.** Body text is 14 px `text-ui` throughout; 15 px remains for headings. Group labels are sentence case.
2. **Tokens.** `theme.css` defines `info` and a `-soft` tint for every tone (`bg-positive-soft`, `bg-caution-soft`, `bg-danger-soft`, `bg-info-soft`), with `caution` and `danger` at the strong values above. Each strong value keeps at least 5.8:1 against the canvas, sidebar and panel fills and against its own tint.
3. **Buttons.** Every variant except `action` is a flat fill with no border, `danger` uses the danger tint with danger text, and a disabled button keeps its fill at half opacity.
4. **Status.** `StatusLabel` has a `running` indicator and a `tint` option. Tools and providers use tinted labels; turn activity and tool call rows use bare ones.
5. **Flatness.** `.ui-surface` is a fill with no border and `ui-list` is a hairline group with no fill. Preview headers use a hairline instead of a second fill.
6. **Spacing.** Pages use a 32 px inset (16 px when narrow), 24 px from the header and 760 px of content.
7. **Settings.** The sidebar holds a settings search and pages grouped App, Agents, Workspace and System. Provider pages open under **Settings / Providers**. The boxed groups of this pass were replaced by flat sections, and later by the outlined cards described under Settings. A light theme swaps the same tokens under `data-theme="light"`.
8. **Composer.** The box holds **+**, the message and Send, with a row of quiet controls (`ui-chip`) under it and outlined buttons for where a new thread runs above. `/` opens a short command menu (`SlashMenu`, 17rem) at the start of the draft or after any space, so it works in the middle of a message: up to three skills, then Model, Effort, Context, Access and Plan mode (each only when the agent offers it, with the current value at the row's end and its levels in the card, applied on click), Project, New thread and app commands with their shortcuts, then All commands. A row with a chevron opens a rounded card on its right while highlighted: a skill's description (read from its file when pointed at), for Model, the models of every agent (the agent in use first, the current one checked) that switch the thread when clicked; Enter on Model still opens the full picker; or, for All skills and All commands, the full list with the description of the one in focus in a second rounded card beside it. Typing replaces the menu with matching commands in one grouped list. From the keyboard, Right enters the card of the highlighted row, Up and Down move inside it (the active choice is announced), Enter or Tab picks, and Left or Escape returns to the list. The cards hide below 44rem.
9. **Empty and preview states.** `EmptyState` is flat with an icon tile; preview-only commands say why they are unavailable.

10. **Design review.** A second walk through the Electron app (mocks in `mocks/design-review.html`) fixed the following:
    - Every icon button is 28 × 28, including menu triggers, copy buttons, message actions and the viewer's zoom controls, which are icons rather than the characters − and +.
    - Fields draw no resting edge; only an error draws a hairline. The composer's Send button is a flat fill.
    - A chip uses the sans face throughout, so a branch is not monospace. The agent's name leaves the model chip below 42 rem.
    - Every row of a menu has an icon when any row does; the sidebar options menu has one on each row. Ellipsis menus use `EllipsisIcon`.
    - Each settings page and each pane tab has its own icon: bell, plug, terminal, info. `TerminalIcon` is a prompt window and `CodeIcon` is for tools, so no two meanings share a glyph.
    - Destructive settings buttons (Delete, Revoke, Reset) use the danger variant, and About's Copy buttons are `CopyButton`. A switch, not an Off and On segment, turns Plan mode on.
    - Search (Command K) is a fixed 420 px panel, shows the highlighted row with the keyboard-focus fill, uses a message icon for threads, a 28 px Close icon and tabs, shows the running ring in place of the search icon while it works, and lists Pin, Navigate and Open as the same keycap and label.
    - Pane tabs always show their full names. The tab strip scrolls sideways instead of shrinking or cutting a name; the selected tab scrolls into view. An end with more tabs beyond it fades, so a tab partly out of view does not look cut off.
    - A struck name means a deleted file; a file left out of a commit is only dimmed. An empty Files preview uses `EmptyState`.
    - A failed turn is the danger notice, never bare red text. The plan in the composer's status card says "Step N of M" while running. Plan progress marks are 4 px squircles and the update dot is a squircle.
    - Pages an agent draws start from a base stylesheet that gives plain buttons the Yokai look and squircle corners.
    - The terminal falls back to an installed Nerd Font for prompt symbols. Bundling a symbols font is not done yet.

11. **Consistency pass** (mock `mocks/consistency-pass.html`). One part for each job, used everywhere: `IconButton`, `Notice`, `Loading` and `Spinner`, `Segments`, and `EmptyState` with the Yokai mark for whole pages. Every page is centred. Project settings open under **Settings / Projects / name**, with **Remove project** as a row. A tool's result has its status and a copy button.

Thread rows in the sidebar show the state as one icon with a shape of its own. Screen readers hear it as the link's description, and a closed project's as its button's.

## Verification

Check every change in Storybook (`pnpm test:storybook`) and in the Electron workbench (`pnpm test:desktop`), and run `pnpm lint`, `pnpm typecheck` and `pnpm test`. Compare against the reviewed mocks at 1440 × 900 and at a narrow width.


## Corners

Every rounded corner is a squircle (`corner-shape: squircle`, applied to all elements in the shared theme). Marks that mean a circle (spinner rings, status dots, the switch thumb) are `rounded-full ui-round`, which sets `corner-shape: round`. Do not use pill shapes or `rounded-full` for anything else: buttons, tabs and chips, including 24–28 px icon buttons, use `rounded-control` (10 px); switch tracks are pills (`rounded-full ui-round`), and progress bars and slider marks use 4 px `rounded-sm`.

## Pull request blocks

The Pull requests tab is drawn only from shared components. Add a block by mapping it to one of them, not by styling a new one.

| Block | Component |
|---|---|
| `heading` | `PageHeading` |
| `status` | `StatusLabel` |
| `notice` | `Notice` |
| `loading` | `Loading`, or a skeleton in the shape of `bones` |
| `facts` | `StatusLabel` for a state, a 12 px icon and quiet text for the rest |
| `empty` | `EmptyState` |
| `list` | `PageGroup`, rows, `Checkbox`, `SearchField`; `tree` adds `Tree` behind the `FilesPanelIcon` toggle; notes are hairline sections under their row |
| `thread` | one inset with its file, code and comments; a resolved one starts closed |
| `footer` | quiet text and `Button`s; pinned with a hairline |
| `field` | `TextField`, `TextareaField`, `Select`, `SwitchRow`, `Segments` |
| `diff` | `Card` with the diff line colors |
| `actions` | `Button` |
| `columns` | two columns from 46 rem of width, side column 20 rem |

The tab uses `PullRequestIcon`, for GitHub and GitLab alike. A screen never picks colors, sizes or icons beyond the named ones.

**Merge** is in the footer with `MergeIcon`, primary only when it can be pressed, and the quiet text beside it gives the reason. Its dialog lists what is merged, then `Segments` for the method, the commit message when squashing, and a `SwitchRow` for the branch. Mock: `docs/mocks/merge-request.html` (B).

A link to a request in a reply is its icon, its title in the link color and its number in quiet text; hovering shows the state in words and the branches above it. Nothing else in a conversation shows a request's state. Mock: `docs/mocks/pull-request-status.html` (L2).

A screen with a refresh time shows what it knows at once and says `Updating` beside the button while newer data loads. A wait shorter than 120 ms is not drawn.

