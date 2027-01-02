# Claude Code

## Set up

Choose **Install** and **Sign in** under **Settings → Providers → Claude Code**, or:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

```bash
claude auth login
```

Yokai looks for `~/.local/bin/claude`. Choose another copy in Settings, or start Yokai with `YOKAI_CLAUDE` set to its path.

## How it works with Yokai

Yokai drives your installed `claude` through Anthropic's Agent SDK. Claude Code keeps its own account, settings, project files, tools and allow rules.

- A new thread starts on the model Claude Code is configured for, unless you chose one under **Model by agent** in Settings. The model picker lists it under its own name, with no separate default.
- The permission mode comes from the thread's [access level](access-levels.md) and Plan mode, not from `defaultMode` in your Claude settings.
- Auto is offered on models that support it. In Auto, Claude Code runs some things without asking.
- Its questions arrive as a card. **Something else** takes your own answer.
- You can steer it mid-turn, fork a reply, and stop its background work.

## Limits

- A running command's output shows only when it ends.
- A version older than 2.1.326 cannot be given Yokai's own tools: pages, the browser, MCP tools and the guide lookup.

More: [Claude Code setup](https://code.claude.com/docs/en/setup).
