---
name: yokai-mock
description: Design a Yokai screen or component as an interactive mock before it is built, with lettered variations made from the app's real components. Use when the user asks for a mock, mockup, variations, a redesign, or a new or improved look for any part of Yokai, and when they ask for changes to a mock. Also covers the step from an approved mock to the app.
---

# Mock a Yokai design

The user reviews designs as working pages and picks by letter. Until they say to build it, change only the mock.

## What the request means

- **mock, variations, redesign, "update the design of"**: work on the mock. Leave `apps/` and `packages/ui/src` alone.
- **"build it", "build B", "apply it"**: build in the app. **"build the mock"** still means the mock.
- **A small fix to something already in the app** (a width, an icon, a misalignment): change the app directly, with no mock.
- While a mock is under review, every tweak goes to the mock. Do not start building because the feedback was positive.

## Make the mock

1. Load the `ui-sdk` skill. Read the parts of `docs/internals/design.md` and `docs/internals/workbench.md` about this surface (search by heading, not the whole files), and the real component in `apps/web/src`. A redesign starts from what the app shows now.
2. Look for an earlier mock in `packages/ui/mocks`. Extend it when it is the same surface; do not make a second folder for each round.
3. For a new one, copy the starter from the repository root and replace every `MOCK_NAME`:

   ```bash
   cp -R .agents/skills/yokai-mock/assets/template packages/ui/mocks/<name>
   ```

4. Build with the components and icons from `packages/ui/src`. If something is missing, compose it from ui-sdk behaviors; do not redraw a shared control.
5. Offer two or three designs that differ in structure, not only in color or spacing. Name them **A · Name**, **B · Name**, and put your recommendation first. Once the user picks one, keep its letter and refine only that one.
6. Use believable content and make the controls work. Cover the states that apply: normal, empty, loading, failed, long text, many items, and several folders or no Git.
7. Build it. This writes `docs/mocks/<name>.html`:

   ```bash
   node packages/ui/mocks/build.mjs <name>
   ```

8. Look at it with `yokai-screenshot` (`mock <name>`), wide and narrow, dark and light. Fix what the checklist below finds before showing it.
9. Show the user the HTML with `SendUserFile` (`display: "render"`). The Browser pane refuses large mock files. Say in a line or two how the designs differ and which you recommend.

## Checklist

These are the corrections the user has had to make most often:

- Icons, labels and numbers share one left edge, one baseline and one right edge, across rows and between header and body. Zoom in to check.
- Flat and tight: edge to edge, 1 px rules instead of boxes, 28 to 30 px rows, no nested padding or indentation that means nothing.
- One responsive layout that reflows with its own width. No separate docked and full-view designs, and nothing jumps when a label changes length.
- An icon wherever one can say it, one meaning per icon, all from the shared set. No tick or chevron that adds nothing.
- Squircle corners from the shared radii. No pills.
- No ellipses in UI text, and no helper text explaining what a control already says.
- Status is one icon with a meaning, not decoration. Finished and idle things show nothing.
- Menus and lists work from the keyboard, and shortcuts are shown with `Keycaps`.
- Only what was asked changed. Keep the parts the user already approved.

## When it is approved

1. Build that design in the app from the same components. Port the behavior, not the mock's sample data or its stage.
2. Compare the app with the mock using `yokai-screenshot` at the same sizes and themes.
3. Update `docs/internals/design.md` if the system changed and `docs/internals/workbench.md` if behavior changed, and link the mock there.
4. Run `yokai-verify` with the matching desktop areas.
5. Leave committing to the user unless they ask.
