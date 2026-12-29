# Testing

| Command | Checks |
|---|---|
| `pnpm lint` | ESLint, with no warnings allowed |
| `pnpm typecheck` | Every package |
| `pnpm test` | Builds, then runs the web and desktop unit tests, including the links in these docs |
| `pnpm test:desktop` | Builds, then drives the real Electron app. Needs a desktop session |
| `pnpm build-storybook` | Builds Storybook |
| `pnpm test:storybook` | Interaction and accessibility checks. Needs Google Chrome |

Lint, typecheck, build and unit tests in one go, printing only failures:

```bash
node .claude/skills/yokai-verify/scripts/check.mjs
```

Add `--desktop side-pane,window` for some of the Electron tests, or `--desktop all`.

## How tests work

- **Fakes only.** Agents are local fake ACP, Claude and Codex processes; local models are fake endpoints; `gh` and `glab` are fake programs. Tests never install agents, read real credentials or post anything.
- Electron tests live in `apps/desktop/test/desktop`, one file per area, and run one file at a time in a temporary profile. They use the real renderer, preload, main process and service.
- A new unit test file must be added to the `test` script in its `package.json`, or it never runs. Electron test files are found by name.

## Test the packaged app

The Electron tests can drive a packaged app in place of the source. Copy it out of the repository first, so that it cannot lean on it:

```bash
ditto dist/Yokai.app /tmp/yokai-packaged/Yokai.app
```

```bash
cd apps/desktop && YOKAI_APP=/tmp/yokai-packaged/Yokai.app node --test --test-concurrency=1 dist/compiled/test/desktop/{window,undo,codex,side-pane,devices,service}.test.js
```

It takes `Yokai Nightly.app` too.

Tests that replace the Keychain or `ssh` inside the service refuse to run this way, as a packaged app ignores the option that loads their stand-ins: `machines`, `remote-threads` and some of `settings`.

## Verified by hand

Automated tests cannot show that a real agent works. These checks used signed-in accounts and disposable folders, on macOS arm64 with Node.js 24.14.1 and pnpm 12.9.1, on December 9, 2026:

| Agent | Version | Checked |
|---|---|---|
| Cursor | CLI `2026.10.01-e373342` | Model list, a text turn, transcript and project restored after a restart |
| Codex | ACP 2.13.0, before the App Server | Eight models, a streamed reply, restored after a restart |
| Claude Code | ACP 0.116.0, before the Agent SDK | 14 models, a streamed reply, resumed after a restart |
| Ollama | 0.33.3 with `llama3:latest` | A streamed reply |
| LM Studio | 0.4.18+1 with a llama3 model | A streamed reply |

Later checks, such as Grok Build 1.0.112, are recorded with the change they belong to in [Decisions](../internals/decisions.md).
