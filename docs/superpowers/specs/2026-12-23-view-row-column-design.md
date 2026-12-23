# Row and column view blocks

## Why
A view is a flat stack of blocks, and `columns` (main and side) is the only layout. Extension authors need to compose their own.

## Design
```ts
type ViewSpace = 0 | 4 | 8 | 12 | 16 | 24 | 32;
{ type: 'row' | 'column'; blocks: ViewBlock[]; gap?: ViewSpace; padding?: ViewSpace; margin?: ViewSpace }
```
- `gap` defaults to 12, `padding` and `margin` to 0. Padding and margin are all four sides. Margin adds to the parent's gap.
- Containers hold any block except `columns`, including other containers, at most 3 containers deep. They may sit inside either side of `columns`.
- Every nested block counts towards the 40-block limit, and id uniqueness covers the whole tree.
- A row aligns its children at the top and wraps. A `row` or `column` inside a row takes an equal share, at least 12 rem, so it drops to its own line in a narrow pane. Other blocks keep their natural width, up to the row's.
- A column stretches its children to its width.
- Containers draw nothing: no fill, border or title.
- Values are steps of the spacing scale, so a view still cannot choose free sizes or class names.

Touches: `packages/sdk` (types), `packages/workbench-contract` (schema, `flatBlocks`), `view-blocks.tsx` (renderer), the example extension, `docs/EXTENSIONS.md`, tests.

## Approaches
- `row` and `column` blocks (picked): the names say what they do.
- One `stack` block with `direction`: one schema, but reads worse in extension code.
- Spacing props on every block: more reach, much more surface, and no way to group.

## Non-goals
Per-side spacing, alignment or width options, fills and borders, removing `columns`.
