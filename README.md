# Yokai

A desktop-first AI agent harness. Connect Claude Code, Codex, Grok Build and Cursor, share [MCP tools](docs/user/mcp-servers.md) between them, and work with files, Git, terminals, a browser and GitHub or GitLab pull requests beside the conversation.

## Run locally

Use macOS, Node.js 24.14.1 or newer and pnpm 12.31.0.

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm build
```

```bash
pnpm start
```

To make a Mac app that runs without this folder, use `pnpm package`.

Then open **Settings → Providers**, choose an agent, and use **Install** and **Sign in**. [Install and start](docs/user/install.md) has the details.

## Documentation

- [User guide](docs/user/README.md): how to use every feature.
- [Internals](docs/README.md#internals): what Yokai is, how it is built and why.
- [Operations](docs/README.md#operations): development, tests and how to write these docs.

You can also ask: in any thread, an agent can [look things up in these documents](docs/user/ask-about-yokai.md).

Contributors and coding agents start with [AGENTS.md](AGENTS.md).
