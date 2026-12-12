# Model picker redesign

Status: draft, waiting for approval.
Mock: [Yokai model picker mocks](https://claude.ai/artifact/C5ZFHLrQqgH8CfpatZeWBE#artboard-Refined) (private), frames titled "D2".

## Intent

Make the model picker comfortable to use and consistent with the workbench design system: every agent visible by name, a stable layout that doesn't jump, and Effort chosen on a slider.

## Goals

- Agents in a row across the top, models below, settings at the bottom.
- All six agents (Claude Code, Codex, Cursor, Ollama, LM Studio, Mock agent) fit on one row at full width.
- The search field and agent row stay in place when the agent changes.
- Effort is a pill slider. Context stays a segmented choice.
- Everything the picker does today keeps working.

## Non-goals

- Model descriptions, presets or a recent-models list.
- Changes to model discovery, IPC contracts, session switching or stored settings.
- Changes to the composer or the model button, which already match the mock.

## Anti-goals

- A second light primary button. "Use model" is the only one; the slider stays gray.
- Losing keyboard operation or accessible names.
- Mock sample model names reaching the app.

## Constraints

- `AGENTS.md` and `docs/WORKBENCH.md` apply: shared theme tokens, 28 px controls, visible keyboard focus, narrow-window reflow.
- The slider uses `@ui-sdk/react/slider` (installed: `@ui-sdk/react` 0.1.0-beta.24). Read the installed docs before writing it.
- `TabbedPicker` has one app caller, `model-picker.tsx`, plus its stories.

## Approaches

| Approach | Trade-off |
|---|---|
| **Change `TabbedPicker` in place and add a slider to the UI package** (chosen) | One picker to maintain. Existing tests must be updated. |
| Build a new picker beside it, then delete the old one | Safer to compare, but duplicates search, tabs and keyboard handling. |
| Only swap the Effort radios for a slider | Smallest change, but leaves out the agent row and sizing. |

You chose the look (variant D, pill slider, fixed height). The choice of how to build it is mine.

## Design

### Popup

- Width `38rem` (608 px), limited to the available width.
- Height `27.5rem` (440 px), limited to the available height. The model list takes the space left over and scrolls.
- Surface, border, shadow, motion and placement stay as they are.
- Order: search, agent row, model list, switch notice, settings.

### Agent row

- Horizontal tabs, 28 px high, with logo and name. The row wraps when it doesn't fit.
- The current agent keeps its dot. An agent with no model keeps "Off".
- Left and Right Arrow move between agents.
- The row is hidden while a search is typed, and results name their agent. Clearing the search brings it back.
- The narrow-width rule that reduces tabs to icons is removed.

### Model list

Unchanged in content and behaviour: check on the current model, "Options" on configurable models, empty-agent and no-match messages.

### Settings

- Rows share a label column: Effort, Context, and Variant for Cursor families that have one.
- "Use model" sits at the trailing end and drops to its own line in narrow windows.
- Loading, error ("Retry", "Use defaults") and apply-at-once behaviour are unchanged.

### Effort slider

- 28 px track on the canvas gray, filled in the edge gray up to the chosen level, a light bar as the thumb, and a dot at each other level.
- The chosen level's name sits beside the track.
- One stop per reported choice, in the order given. "Agent default", when offered today, is the first stop.
- Maximum width 300 px.
- Accessible name "Effort". The announced value is the level name, plus "Current" or "Recommended" when it applies.
- Arrow keys, Home and End move between levels. Choosing a model with settings moves focus to the slider.
- With fewer than two choices, show the segmented choice instead.
- Moving the slider changes nothing until "Use model".

## Files

| File | Change |
|---|---|
| `packages/ui/src/tabbed-picker/tabbed-picker.tsx` | Layout, size, agent row, search state |
| `packages/ui/src/slider/` (new, with a story) | Stepped pill slider, exported from `index.ts` |
| `apps/web/src/features/sessions/components/model-picker.tsx` | Use the slider for Effort, focus handling |
| `packages/ui/src/tabbed-picker/tabbed-picker.stories.tsx` | Settings story uses the slider |
| `packages/ui/test/storybook.test.ts` | Left and Right Arrow on agents, slider assertions |
| `apps/desktop/test/desktop.test.ts` | Effort radios become the slider; the agent row is hidden during search |
| `docs/WORKBENCH.md` | Rewrite the **Model** paragraph |

## Done when

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:desktop` and `pnpm test:storybook` pass.
- Storybook and the desktop app have been checked at full and narrow widths, with the keyboard, with both sidebars open, and with a long Cursor effort list.

## My calls to check

- **Hiding the agent row during search.** The mock does this. Today the row stays visible.
- **Effort order.** The slider assumes providers report levels from low to high. Cursor's are already sorted; Codex and Claude Code order is not verified.
- **A short window** shrinks the popup below 440 px, so the agent row can sit higher or lower than in a tall one.

## Left to the builder

The slider's component name and props, the exact class names, and how the stories show it.

## Revision, 2026-12-12

The agent row became a rail of agent logos on the left (variant I on the mock canvas), and the popup shrank to 400×300. Hovering a logo names the agent, Up and Down Arrow move between agents, and the rail hides while searching. The selected agent's name sits above its models.
