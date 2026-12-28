# Codex

## Set up

Choose **Install** and **Sign in** under **Settings → Providers → Codex**, or:

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
```

```bash
codex login
```

Yokai looks for `~/.local/bin/codex`. Choose another copy in Settings, or start Yokai with `YOKAI_CODEX` set to its path.

## How it works with Yokai

Yokai starts the Codex App Server. Models and effort levels come from your account.

- **Plan mode** explores with a read-only sandbox. **Request changes** goes on planning; **Implement plan** starts a normal turn at the thread's access level.
- **Steer** it by typing while it works. Text only.
- **Changed files** shows the whole patch of the turn, shell commands included when Codex reports them.
- **Fork conversation** works for replies Yokai can match to Codex's own history.
- Subagents and background commands appear in [Subagents](subagents.md), with their output.

## Limits

- Codex permission profiles are not offered; use [access levels](access-levels.md). A level your organisation rules out asks instead.
- Codex manages the context length itself.
- Yokai's briefing for agents takes the place of `developer_instructions` in your Codex configuration.
- Paths saved for the old `codex-acp` and the `YOKAI_CODEX_ACP` variable are ignored.

More: [Codex authentication](https://developers.openai.com/codex/auth).
