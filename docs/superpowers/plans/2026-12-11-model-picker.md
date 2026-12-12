# Model Picker Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build the approved D2 model picker: agents across the top, fixed size, Effort on a pill slider.

**Architecture:** Change `TabbedPicker` in place and add `PickerSlider` beside `PickerChoices`. `model-picker.tsx` picks the control for each setting.

**Tech Stack:** React, `@ui-sdk/react` 0.1.0-beta.24 (`slider`, `tabs`), Tailwind theme tokens, Storybook, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-model-picker-design.md`

## Global Constraints

- Popup `38rem` wide and `27.5rem` high, each limited to the available space.
- Controls 28 px; shared theme tokens only; "Use model" is the only primary button.
- No changes to discovery, IPC contracts or session switching.
- No commits: the working tree holds other uncommitted work.

## Review Focus

- A setting with one choice shows a segmented choice, not a slider (Task 3).
- "Agent default" is the first stop and applies as no effort setting (Task 3).
- Seven Cursor levels stay operable by keyboard (Task 1).
- A short or narrow window keeps "Use model" on screen (Task 2).
- Options arriving late move focus to the slider (Task 3).

### Task 1: `PickerSlider`

**Files:** `packages/ui/src/tabbed-picker/tabbed-picker.tsx`, `tabbed-picker.stories.tsx`, `packages/ui/src/index.ts`, `packages/ui/test/storybook.test.ts`

**Interfaces:** `PickerSlider({ label: string; value: string; items: readonly PickerItem[]; onValueChange(value: string): void; disabled?: boolean })`, the same props as `PickerChoices`. The thumb input is a `slider` named `label`, with `aria-valuetext` of the item label plus `, detail` when present.

- [ ] Test first: in the `model-settings` story, slider `Effort` has `aria-valuetext` "Low"; End gives "Max"; Home gives "Low"; applying "High" shows it on the trigger. Run `pnpm test:storybook`, expect a failure on the missing slider.
- [ ] Implement, run again, expect pass.

### Task 2: Picker layout

**Files:** `tabbed-picker.tsx`, `storybook.test.ts`

- [ ] Test first: ArrowRight moves between agent tabs; the tab list is hidden while a search is typed; the dialog is 608 px wide and 440 px high at a 1280×720 viewport; at 360×480 it fits the viewport. Expect failures.
- [ ] Horizontal wrapping tabs, list filling the remaining height, fixed popup size. Run, expect pass.

### Task 3: Model settings

**Files:** `apps/web/src/features/sessions/components/model-picker.tsx`, `apps/desktop/test/desktop.test.ts`

**Interfaces:** consumes `PickerSlider`. Effort uses it when there are two or more items, otherwise `PickerChoices`.

- [ ] Update the desktop test to drive Effort as a slider; run `pnpm test:desktop`, expect failure.
- [ ] Use the slider; focus the first setting control (slider, else checked radio) when options are ready. Run, expect pass.

### Task 4: Docs and checks

**Files:** `docs/WORKBENCH.md`, `packages/ui/README.md`

- [ ] Rewrite the **Model** paragraph and the `TabbedPicker` table row.
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:desktop && pnpm test:storybook`, all pass.
- [ ] Screenshot the stories at full and narrow widths.
