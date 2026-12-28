# Writing documentation

People read these pages, and so do agents: `yokai_docs` searches them to answer questions about Yokai. A stale page becomes a wrong answer.

## Where a fact goes

| Fact | Place |
|---|---|
| How to do something, what to expect, a limit a person meets | `docs/user/` |
| How a part works, a contract, a constraint | `docs/internals/` |
| Why it is this way, or what was verified | `docs/internals/decisions.md` |
| A command or a check for the repository | `docs/operations/` |

Say it once and link to it. If a user page and an internal page overlap, the user page has the steps and the internal page has the mechanism.

## When behavior changes

Update the page in the same change. Coding agents follow the `yokai-docs` skill for this, in `.claude/skills` and `.agents/skills`. Rewrite the passage so it describes Yokai now; do not add "previously" or "as of". A new user page needs a line in the [user guide's index](../user/README.md).

## How to write

- Start from the reader's task. Put the answer first and exceptions after it.
- Use the exact label shown in the app, in bold: **Settings → Providers**.
- Use words a person would search for in headings and first sentences. The tool returns whole sections, so each `##` section should make sense alone.
- Keep sections short. Prefer a table for comparisons and a list for limits.
- State limits plainly, including what is untested.
- Leave code names, file names and reasons out of user pages, unless a person needs them.
- Write shell commands one to a block, tagged `bash`.
- No ellipses in labels, as in the app.

## Checks

`pnpm test` fails when a relative link or an anchor in `docs/`, the README or AGENTS.md leads nowhere, when a user page is missing from the index, or when the [shortcuts page](../user/keybindings.md) lacks an action.

After building, ask the tool what an agent would see:

```bash
node -e "import('./apps/desktop/dist/compiled/src/agents/yokai-docs.js').then(({ callYokaiDocs }) => console.log(callYokaiDocs({ query: 'pair a phone' }, 32768)))"
```
