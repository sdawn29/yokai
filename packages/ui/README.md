# Yokai UI

This workspace package provides styled UI SDK controls, Hugeicons and the grayscale theme shared by the workbench and Storybook. Feature components live in the web app. UI SDK and Hugeicons imports are kept inside this package. Add new glyphs through the named exports in `src/icons.tsx` so icons inherit the grayscale theme and icon-only buttons retain accessible labels.

| Component | Usage |
| --- | --- |
| `Button` | Use `primary`, `secondary` or `ghost` for standard actions and `contrast` for the composer's send and stop controls. Provide an accessible label for icon-only actions. |
| `Textarea` | Use the default inset surface for standalone fields. Set `surface="embedded"` inside a `ui-input-shell` to give the containing surface a single focus border. |
| `TextField`, `TextareaField` | Provide a visible `label` for short inputs or editors. `TextareaField` also associates the supplied validation error with the control. |
| `PanelTabs` | Pass typed tab values, content and a label for the tab list. Arrow keys move between tabs. |
| `CommandMenu` | Pass open state, command IDs and titles, and a selection callback. Escape dismisses the dialog and restores focus. |
| `Modal` | Supply an open state and title. Set `initialFocus` to focus a form field on open and use `dismissible` to keep the modal open during a pending action. |
| `Select` | Provide an accessible label, a controlled value and labeled items. Set `side="top"` near the bottom of the window. Use `variant="pill"` for a prominent control with a wider menu, and `align="end"` to align its trailing edge. |
| `TabbedPicker` | Supply named groups with optional icons, a controlled value, and unique option values. Tabs browse one group and search spans all groups. Searchable keywords can contain identifiers that users may know. |
| `Tooltip` | Wrap a focusable control when a short hover hint helps. It uses the workbench palette and opens on keyboard focus. Give the control an accessible name and use this component for visible hover hints. |
| `SwitchRow` | Use for an immediately applied setting with a stable label and an optional description. |
| `PageHeading` | Groups a page title with its description, metadata and primary actions. |
| `EmptyState` | Describes an empty or unavailable section and can offer a recovery action. |
| `StatusLabel` | Displays short readable state. Its optional dot supports quick scanning. |

Each component's stories sit beside its implementation. The preview imports the same Tailwind theme as the web app.

Compact grayscale is the default. Use `min-h-control` for 28 px controls, `min-h-toolbar` for 44 px toolbars, `ui-row` for compact lists and metadata, and `ui-section-title` for section headings. Rows can grow for long labels. The [workbench design direction](../../docs/WORKBENCH.md#design-direction) covers page layout and responsive behavior.

The theme uses separate colors for pane backgrounds, inset fields, raised actions and keyboard focus. Use `ui-surface` for a content panel, `ui-list` for grouped rows, and `ui-inset` for recessed content. Separate regions with their fills first. Use `rule-b`, `rule-t` or `ui-dividers` when regions need a seam and `ui-edge` for floating panels. These strokes use a half CSS pixel on high-density displays and one CSS pixel elsewhere. Keep the field boundary and focus treatment visible on interactive controls.

Use the `control`, `field`, `surface` and `overlay` radius tokens to match the component's scale. `ui-squircle` softens larger corners in supporting browsers and falls back to the specified radius elsewhere. Use fully rounded shapes for pills and circular actions.

```sh
pnpm storybook
pnpm build-storybook
pnpm test:storybook
```

The browser check requires Google Chrome. It opens the built stories locally and checks keyboard behavior, focus and selected accessibility rules with axe.
