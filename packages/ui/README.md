# Yokai UI

This workspace package provides styled UI SDK controls, Lucide icons and the grayscale theme shared by the workbench and Storybook. Feature components live in the web app. UI SDK and Lucide imports are kept inside this package. Add new glyphs through the named exports in `src/icons.tsx` so icons inherit the grayscale theme and icon-only buttons retain accessible labels. The CSS masks UI SDK draws on parts without an icon come from `src/glyphs/`; keep them as same-origin files, because the desktop renderer's `img-src 'self'` policy blocks `data:` images.

| Component | Usage |
| --- | --- |
| `Button` | Use `primary` for the one main action on a screen, `secondary` or `ghost` for other actions, `danger` to confirm a destructive one and `action` for the composer's send and stop controls. Provide an accessible label for icon-only actions. |
| `Textarea` | Use the default inset surface for standalone fields. Set `surface="embedded"` inside a `ui-input-shell` to give the containing surface a single focus border. |
| `TextField`, `TextareaField` | Provide a visible `label` for short inputs or editors. `TextareaField` also associates the supplied validation error with the control. |
| `Disclosure` | A `summary` and its detail, closed until opened. Built on UI SDK Collapsible. |
| `BaseButton`, `Toggle` | The unstyled UI SDK button and toggle, for rows and icon buttons that bring their own classes. |
| `PanelTabs` | Pass typed tab values, content and a label for the tab list. Arrow keys move between tabs. |
| `CommandMenu` | Pass open state, command IDs and titles, and a selection callback. Escape dismisses the dialog and restores focus. |
| `ActionMenu` | A short list of actions behind an icon button. Give the button a `label`. Items can be disabled, carry a `detail` and be marked `danger`. |
| `Modal` | Supply an open state and title. Set `initialFocus` to focus a form field on open, `finalFocus` to choose where focus returns, and use `dismissible` to keep the modal open during a pending action. |
| `Select` | Provide an accessible label, a controlled value and labeled items. Set `side="top"` near the bottom of the window. Use `variant="filled"` for a prominent control with a wider menu, `variant="chip"` for a quiet control in the composer's footer, which `iconOnly` cuts to its icon, and `align="end"` to align its trailing edge. |
| `WherePicker` | Where a thread runs: a project, places and folders with their branches in one popover. The parent controls `view`, so a shortcut can open it at the projects. Omit `project` and `places` once the choice is fixed; `locked` says why branches cannot be switched. |
| `TabbedPicker` | Supply named groups with optional icons, a controlled value, and unique option values. A rail of icon tabs, named on hover, browses one group, search spans all groups and hides the rail, and the popup keeps one size. Searchable keywords can contain identifiers that users may know. `emptyGroup` renders a group with no items, `groupChangeNotice` warns while browsing away from the current group, and `settings` shows a value's options under the list before it applies. `PickerChoices` is the segmented control used there. `PickerSlider` takes the same props for two or more ordered items, lowest first. |
| `Tooltip` | Wrap a focusable control when a short hover hint helps. It uses the workbench palette and opens on keyboard focus. Give the control an accessible name and use this component for visible hover hints. |
| `SwitchRow` | Use for an immediately applied setting with a stable label and an optional description. |
| `PageHeading` | Groups a page's one `h1` with its description, a line of metadata and its actions. |
| `PageGroup` | A labelled group of related content on a page. |
| `EmptyState` | Describes an empty or unavailable section with an icon tile, one line of reason and a recovery action, laid out flat at the page inset. |
| `StatusLabel` | Displays short readable state. Its optional `indicator` adds a shape in the matching tone: `on`, `off`, `running`, `attention` or `failed`. Set `tint` in lists, headers and page metadata to add the tone's soft background; leave it off in dense rows. |

Each component's stories sit beside its implementation. The preview imports the same Tailwind theme as the web app.

Compact grayscale is the default. Use `min-h-control` for 28 px controls, `min-h-toolbar` for 44 px toolbars, `ui-row` for compact lists and metadata, and `ui-section-title` for section headings. Rows can grow for long labels. The [workbench design direction](../../docs/internals/workbench.md#design-direction) covers page layout and responsive behavior.

The theme uses separate colors for pane backgrounds, inset fields, raised actions and selection. Keyboard focus is a 2 px ring; use `ui-focus-ring` to draw it inside a row. Use `ui-surface` for a content panel, `ui-list` for grouped rows, and `ui-inset` for recessed content. Separate regions with their fills first. Use `rule-b`, `rule-t` or `ui-dividers` when regions need a seam and `ui-edge` for floating panels. These strokes use a half CSS pixel on high-density displays and one CSS pixel elsewhere. Keep the field boundary and focus treatment visible on interactive controls.

Use the `control`, `field`, `surface` and `overlay` radius tokens to match the component's scale. Every rounded corner is a squircle, drawn with `corner-shape: squircle` on all elements, and the radius tokens set its size. Do not use fully rounded pill shapes: switches, status dots, progress bars and slider thumbs take `rounded-md` or `rounded-sm`.

```sh
pnpm storybook
pnpm build-storybook
pnpm test:storybook
```

The browser check requires Google Chrome. It opens the built stories locally and checks keyboard behavior, focus and selected accessibility rules with axe.
