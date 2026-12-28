---
name: yokai-docs
description: Add or update the Yokai documentation entry for a feature. Use every time a Yokai feature, setting, shortcut, command, limit, label or provider capability is added, changed or removed, in the same change and before saying the work is done or committing, even if the user does not mention docs. Also use when asked to document something or to check whether the docs are current.
---

# Document a Yokai change

Agents in Yokai answer questions from `docs/` through the `yokai_docs` tool. A feature without an entry does not exist to them, and a stale entry is a wrong answer.

## Does it need an entry?

| Change | Do |
|---|---|
| New feature | Add a `##` section to the page a person would look in. Add a page only when no page fits |
| Changed behavior, label, default or limit | Rewrite the passage so it is true now. Add nothing beside it |
| Removed or turned off | Remove it everywhere, or say plainly that it is off |
| A contract, process, storage or security change | Update the page in `docs/internals/` too |
| A choice someone may question later | Add a dated section to `docs/internals/decisions.md` |
| Refactor, test, or a fix that restores what the docs already say | Nothing. Say so in your report |

A mock or a plan is not a feature. Document it when it is built.

## Write it

1. List what a person can now see or do differently, from the diff (`git diff HEAD` and new files), not from the plan.
2. Find every place that mentions it, including the old name or value:

   ```bash
   grep -rniE "old label|feature name" docs --include='*.md'
   ```

3. Read `docs/operations/documentation.md` for where a fact goes and how to write it, then the page you will change.
4. Write the entry: what it does, how to use it, then its limits. Copy labels and defaults from the source, and never describe something you have not seen in the code.
5. Update what goes with it:

   | Change | Also update |
   |---|---|
   | New page | A line in `docs/user/README.md`, or in `docs/README.md` for internals and operations |
   | Setting | `docs/user/settings.md` |
   | Shortcut | `docs/user/keybindings.md` |
   | What an agent supports | The table in `docs/user/providers.md` and that agent's page |
   | `yokai` command | The table in `docs/user/cli.md` |
   | Stored file, or something that leaves the Mac | `docs/user/data-and-privacy.md` |
   | Something that can go wrong | `docs/user/troubleshooting.md` |

## Check it

1. Build, then run the docs tests. They check links, anchors, the guide's index and the shortcuts:

   ```bash
   pnpm build && node --test apps/desktop/dist/compiled/test/yokai-docs.test.js apps/web/src/features/shortcuts/documented.test.ts
   ```

2. Ask the tool the question a person would ask, in their words rather than the page's. Replace the query:

   ```bash
   node -e "import('./apps/desktop/dist/compiled/src/agents/yokai-docs.js').then(({ callYokaiDocs }) => console.log(callYokaiDocs({ query: 'pair a phone' }, 32768).text))"
   ```

   If the entry is not among the results, put the words people use in its heading or first sentence.

In your report, name the pages you changed, or say why none needed it.
