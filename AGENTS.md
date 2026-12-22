# Yokai — repository instructions

Yokai is a new, desktop-first, general-purpose AI agent harness. Do not assume any previous project code or architecture exists. Read README.md and docs/PRODUCT.md, ARCHITECTURE.md, EXTENSIONS.md, AGENTS.md, SECURITY.md, WORKBENCH.md, DESIGN.md, ROADMAP.md and DECISIONS.md before implementation.

- Implement one vertical slice at a time; do not scaffold empty packages for speculative features.
- Keep domain integrations outside core. First-party extensions use the same public SDK as community extensions.
- Use strict TypeScript, explicit contracts, runtime validation at IPC and extension boundaries, cancellation, structured errors, and tests.
- Keep Electron renderer unprivileged; use a narrow typed preload bridge. Never expose raw IPC, Node or credentials to webviews.
- Treat extension processes as trusted executable code until enforceable sandboxing exists. Do not advertise process separation as a security boundary.
- Keep agent and model integrations behind adapters; negotiate capabilities rather than assume parity. Do not extract credentials from existing applications.
- Use mocks for automated external-agent and connector tests. Never post reviews, mutate tickets, install agents or access real secrets in tests.
- Verify dependency APIs against current official docs before using them; record versions and assumptions. Do not invent APIs.
- Before using UI SDK, follow the `ui-sdk` skill if installed and read `node_modules/@ui-sdk/react/docs/llms.txt` from `packages/ui`. When building a new component, search `node_modules/@ui-sdk/react/docs/core.md` by heading and read `node_modules/@ui-sdk/react/docs/rendering.md`.
- Use the compact grayscale workbench as the default design for new screens. Reuse the shared spacing tokens, keep metadata beside the rows it describes, and preserve keyboard focus and narrow-window reflow. See `docs/WORKBENCH.md` for behavior and `docs/DESIGN.md` for the visual system: flat surfaces, color only for state, the type and spacing scales and the shared components.
- No ellipses in UI text: no `…`, `...` or `⋯` in labels, buttons, menu items, placeholders, status or loading messages, or mockups. A dialog-opening action is `Delete`, not `Delete…`. Cutting a user's own long text short may still be marked, and the `EllipsisIcon` menu button stays.
- `apps/web` is only the renderer UI of the Electron desktop app. Never run, preview or audit it standalone (no `vite`, `dev:web` or browser pane on localhost). Do all visual review, screenshots and verification in the Electron app (`pnpm start`, `pnpm test:desktop`), and use Storybook only for shared `@yokai/ui` components.
- Design rules for every UI change, from the December 2026 design review (full detail in `docs/DESIGN.md`, mocks in `docs/mocks/design-review.html`). Read `docs/DESIGN.md` before touching UI, and review the result in the Electron app against these:
  - Every rounded corner is a squircle; never `rounded-full` except a spinner ring. Use the shared radii (6, 10, 14, 18, 22 px) and the 4 px spacing scale (4, 8, 12, 16, 24, 32); avoid half steps such as `1.5` and `2.5` and arbitrary pixel sizes.
  - Use icons wherever an icon can say it; never the characters `−`, `+`, `×` or a word like Options or Esc where an icon or keycap fits. One meaning per icon: do not reuse a glyph for a different concept (`TerminalIcon` is a prompt window, `CodeIcon` is for tools).
  - Every icon button is 28 × 28 (`size-control`) with a 16 px icon, an accessible name and a tooltip. Controls are 28 px, fields 32 px, rows 30 px.
  - Build from `@yokai/ui`; do not restyle or redraw a shared component. Icon-only buttons are `IconButton`, copy actions are `CopyButton`, destructive actions are the `danger` button, on/off settings are `Switch`, failures are `Notice` (`block`, `strip` or `line` by place, never a bare `role="alert"`), waits are `Loading`, empty areas are `EmptyState`. Whole pages use `PageLoading` and `PageUnavailable`, the only two states that show the Yokai face.
  - Flat surfaces: a fill step or a hairline group, never both. Fields have no resting edge; only an error draws one. Color means state and never stands alone.
  - Every row of a menu has an icon if any row does. Pages are centred in the workspace (`.page-content`, 32 px inset) and have a Section / Page breadcrumb and one title. Fixed labels and tab names are never truncated, shortened or given an ellipsis; let the strip scroll or wrap instead.
  - Keep minimal: no decoration, no extra borders, no text where a shared component already exists. When a screen is new or changed, add or update a mock under `docs/mocks` for approval first, then update `docs/DESIGN.md` when the system changes.
- Run relevant lint, typecheck and tests; report actual results, unresolved risks and next steps. Update documentation when contracts change.
- Initial scope is roadmap milestone 1 only unless explicitly requested otherwise. Prefer small working implementations over speculative abstractions.
