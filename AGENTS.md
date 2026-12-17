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
- Run relevant lint, typecheck and tests; report actual results, unresolved risks and next steps. Update documentation when contracts change.
- Initial scope is roadmap milestone 1 only unless explicitly requested otherwise. Prefer small working implementations over speculative abstractions.
