# Theme engine and window redesign

Status: on December 23, 2026 the project owner chose the theme engine only. **Theme engine** is built; **Window** is not, so there is no `frame` surface and the Yokai mark keeps its color outside the theme previews. Mock: `docs/mocks/theme-engine.html` (source in `packages/ui/mocks/theme-engine`).

## Why

Asked for: look at the design with fresh eyes, improve it significantly, and build a theme engine like Linear's.

Found in the Electron app at 1440 × 900, in dark, light and Ruri:

- Sidebar, workspace and pane are nearly the same gray, so hairlines do the work of hierarchy.
- The right pane opens as a 288 px column holding two to four links.
- Four navigation rows and their keycaps outweigh the threads. A finished thread shows no age.
- The composer's choices are outlined chips outside the box they belong to.
- A new thread is a blank page.
- Each color theme is about 45 values written by hand, so there are three and nobody can make one.

## Theme engine

- A theme is `{ base, accent, contrast }`: two `#rrggbb` colors and 0 to 100. `createTheme` works out every color token in OKLCH.
- Text is chosen by contrast ratio, not by a fixed gray. Text, accent text and tones keep 4.5:1 on every surface; button text keeps 4.5:1 on the accent. Extreme bases are pulled to a range where that holds.
- State tones keep their hue and move in lightness only when a surface needs it. Syntax and terminal colors get the same treatment.
- The saved preference is `themes: { dark, light }`, one theme for each mode. `theme` stays Dark, Light or System. A saved `palette` becomes its matching pair.
- Presets are pairs of the same three values: Ink (still the default), Ruri, Matcha, Kaki, Sumire, Yoru. A preset is selected when the values match, so no custom flag is stored.
- Copy and paste a theme as `#1b1310,#f0875a,30`. Pasted text is validated, and preferences are validated again at the IPC boundary.
- The renderer sets the tokens on the document. The window background, terminal and diagrams, which cannot read CSS variables, take the same generated values.
- Transitions are off for the frame a theme changes in.

## Window

- A new `frame` surface holds the sidebar. The workspace and the right sidebar are sheets on it, 8 px apart, with 14 px corners.
- Sidebar: New thread with Search beside it, then Needs you, Projects and Threads. Rows show state at the start and age at the end; actions replace the age on hover or focus. Extensions, Tools and Settings are icon buttons beside Home.
- The right sidebar is part of the window: open by default at 384 px, resizable, and hidden or shown with one button. The choice is remembered. Its tabs start as Changes, Files and Terminal, and **+** adds Subagents, another Files or another Terminal.
- It always shows content. A thread opens on Changes and a new thread on Files, until you choose a tab. The launcher shows only after every tab is closed.
- When the window has no room for it, it starts hidden and opens over the workspace. Settings, Extensions and Tools do not have one.
- Composer: one box with its choices in a row inside it.
- Thread: prose is capped at 640 px, cards at 720 px.
- New thread: the spirit, one question, the composer, then up to three recent threads.
- Appearance: themes come first, then the three values, sharing and the existing rows.
- The Yokai mark in the app takes the accent. The app icon does not change.

This changes three rules in `docs/DESIGN.md`: the brand mark may take the accent, the chips move inside the composer, and the right sidebar opens with tabs instead of a launcher.

## Approaches

1. **Generate every token from three values in TypeScript (chosen).** One pure function that can be tested, and it also serves the terminal, diagrams and window background.
2. **CSS relative colors.** Less code, but CSS cannot guarantee a contrast ratio and the terminal cannot read the result.
3. **More hand-written palettes.** The smallest change, but people still cannot make a theme.

## Not included

A separate sidebar theme, themes from extensions, a theme gallery, and changes to component behavior or settings pages other than Appearance.

## Order

1. Engine, preference and migration, Appearance page.
2. Frame, sheets and sidebar.
3. Right sidebar, composer, thread width, new thread.

Each step ends with unit and Electron tests, and updates `docs/DESIGN.md` and `docs/WORKBENCH.md`.
