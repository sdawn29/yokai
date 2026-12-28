# Grok Build

Grok Build is xAI's `grok` command.

## Set up

Choose **Install** and **Sign in** under **Settings → Providers → Grok Build**, or:

```bash
curl -fsSL https://x.ai/cli/install.sh | bash
```

```bash
grok login
```

Yokai looks for `~/.grok/bin/grok`. Choose another copy in Settings, or start Yokai with `YOKAI_GROK` set to its path.

## How it works with Yokai

- Models and effort come from your account. Yokai shows the last list at once and refreshes it behind the scenes.
- It supports Plan mode, questions, steering, forking, subagents and background commands.
- Yokai sets the permission mode of every session, so an always-approve setting in your Grok configuration does not apply. `/always-approve` and `/auto-review` are not offered.

## Limits

- It runs `mkdir`, `touch` and read-only commands without asking, even at Ask.
- **Changed files** covers its edit tools, not changes made by shell commands.
- Threads that an earlier Yokai moved from Cursor to Grok Build stay with Grok Build.

More: [Grok Build reference](https://docs.grok.com/build/cli/reference).
