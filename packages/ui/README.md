# Yokai UI

This workspace package provides styled UI SDK controls, Hugeicons and the grayscale theme shared by the workbench and Storybook. Feature components live in the web app. UI SDK and Hugeicons imports are kept inside this package. Add new glyphs through the named exports in `src/icons.tsx` so icons inherit the grayscale theme and icon-only buttons retain accessible labels.

| Component | Usage |
| --- | --- |
| `Button` | Use `primary`, `secondary` or `ghost` and provide an accessible label for icon-only actions. |
| `Textarea` | Use the default inset surface for standalone fields. Set `surface="embedded"` inside a `ui-input-shell` to give the containing surface a single focus border. |
| `TextareaField` | Provide a visible `label` and an optional validation `error`. The field associates the label and error with the control. |
| `PanelTabs` | Pass typed tab values, content and a label for the tab list. Arrow keys move between tabs. |
| `CommandMenu` | Pass open state, command IDs and titles, and a selection callback. Escape dismisses the dialog and restores focus. |
| `Modal` | Supply an open state and title. Set `initialFocus` to focus a form field on open and use `dismissible` to keep the modal open during a pending action. |

Each component's stories sit beside its implementation. The preview imports the same Tailwind theme as the web app.

The theme uses separate colors for pane backgrounds, inset fields, raised actions and keyboard focus. Use `ui-surface` for a content panel and `ui-inset` for recessed content such as code or a set of tabs. Both use fill to define the surface. Use `rule-b` or `rule-t` when regions need a divider. These rules use a half CSS pixel on high-density displays and one CSS pixel elsewhere.

```sh
pnpm storybook
pnpm build-storybook
pnpm test:storybook
```

The browser check requires Google Chrome. It opens the built stories locally and checks keyboard behavior, focus and selected accessibility rules with axe.
