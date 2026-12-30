---
name: yokai-verify
description: Run Yokai's lint, typecheck, build and tests, choosing the desktop tests that match the change and printing only failures. Use after changing Yokai code, before saying work is done or committing, and when asked to run or fix the tests.
---

# Verify a Yokai change

Lint, typecheck, build and unit tests are quick. The full Electron suite takes 2 to 5 minutes, so run only the areas you changed while working, and the full suite at most once, at the end.

```bash
node .claude/skills/yokai-verify/scripts/check.mjs                                # lint, typecheck, build, unit tests
node .claude/skills/yokai-verify/scripts/check.mjs --desktop side-pane,window     # and these Electron test files
node .claude/skills/yokai-verify/scripts/check.mjs --desktop-only --desktop side-pane --name "Changes reviews"
node .claude/skills/yokai-verify/scripts/check.mjs --desktop all --storybook      # everything
```

It always builds first, prints one line per check, and on failure prints the failing tests and the path of the full log. Do not pipe it through `grep` or `tail`. For the full suite, use a 10-minute timeout or run it in the background.

## Choose the desktop areas

Start with `git diff --name-only`, then pick by what changed:

| Changed | Areas |
|---|---|
| Changes, Files, Terminal or Summary | `side-pane` |
| Composer, `/` menu, Search, shortcuts | `composer,commands` |
| Model picker, effort | `models` |
| Replies, tool calls, approvals, attachments | `replies` |
| Sidebar, window, navigation | `window,history` |
| Settings, provider setup | `settings` |
| Updates of Yokai itself | `app-updates` |
| Codex, Claude, or Grok and Cursor adapters | `codex`, `claude` or `acp` |
| Ollama or LM Studio | `local-models` |
| Worktrees | `worktree` |
| Phone, pairing, paired Macs | `devices,machines,remote-threads` |
| Pull requests, agent reviews | `pull-requests` |
| Service, IPC, preload | `service,window` |
| `packages/ui` components | the areas that use them, and `--storybook` |
| `apps/site` | none; the site's own tests build it |
| Only docs or mocks | none; run `pnpm lint` and `pnpm typecheck` |

Not sure? Search `apps/desktop/test/desktop` for the label or role you changed. Run `--desktop all` for changes to shared contracts, `agents/sessions.ts`, the test launcher or the app shell, and before a large commit.

## When a test fails

1. Read the failure and decide whether the change caused it. If the UI changed on purpose, update the test to the new behavior; never loosen it just to pass.
2. Rerun only that test with `--desktop-only --name`. Do not rerun the whole suite to check one fix.
3. If it passes alone without a fix, run it twice more. Report it as flaky, by name, with what you saw. Do not call it fixed.
4. After the last fix, run the affected areas once more.

A new unit test file must be added to the `test` script in its `package.json`, or it never runs. Desktop test files are found by name.

## Rules

- Tests use fakes. Never install agents, use real credentials or post anything.
- Do not close a Yokai the user has open. A build replaces the files it loads, so tell the user to restart it to see the change.
- Two sessions building in this folder at once can break each other. If a build fails in files you did not touch, check `git status` first.
- If a feature was added, changed or removed, follow the `yokai-docs` skill before saying the work is done.
- Report what ran, what passed, and what you skipped. For a visible change, also look at it with `yokai-screenshot`.
