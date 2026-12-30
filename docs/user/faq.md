# Frequently asked questions

**Is Yokai an AI model?** No. It is a window for agents you already use. See [How it works](README.md#how-it-works).

**Do I need an API key?** No. Sign in to each agent with its own account. Yokai passes on no API-key variables.

**Does Yokai cost anything on top?** It sells no tokens. Your agents use your own plans. Titles, summaries and drafted commit messages use a little of them.

**Which agents work?** Claude Code, Codex, Grok Build and Cursor. [Compare them](providers.md#what-each-supports).

**Can I use local models?** Not at the moment. [Ollama and LM Studio are turned off](providers-local-models.md).

**Can I change agent in the middle of a thread?** Yes, between turns. The new agent starts fresh, and you can [include the conversation](threads.md#switch-agent-or-model) with your next message.

**Can several agents work at once?** Yes, each in its own thread. Use [worktrees](worktrees.md) so they do not edit the same files.

**Does it work without Git?** Yes, without branches, worktrees and commits.

**Can I use it on my phone?** Yes, [on the same network as your Mac](devices.md).

**Does it run on Windows or Linux?** It is built and tested on macOS only.

**Can an agent see my terminal?** No, only the output you put in a message and send. See [Terminal](terminal.md).

**Can an agent see my browser sign-ins?** It can use sites you signed in to in Yokai's own [browser](browser.md#sign-ins), after you allow the site. It cannot use Chrome's or Safari's.

**Can I install extensions?** No. Connect other tools as [MCP servers](mcp-servers.md). [GitHub and GitLab pull requests](pull-requests.md) are built in.

**Can Yokai run agents on a schedule?** No.

**Where is my data?** [On your Mac](data-and-privacy.md).
