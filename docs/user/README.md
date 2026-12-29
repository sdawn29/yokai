# Yokai user guide

Yokai is a desktop app for working with AI agents. It drives the agents already installed on your Mac (Claude Code, Codex, Grok Build and Cursor) from one window, with your projects, files, Git changes, terminals and a browser beside the conversation.

## How it works

- **Your agents do the work.** Yokai is not a model and sells no tokens. Each agent keeps its own account, settings and tools, and talks to its own provider.
- **Threads** are conversations. Each has one agent at a time, which you can change between turns.
- **Projects** are named groups of local folders. A thread in a project works in those folders. A thread with **No project** gets an empty folder of its own.
- **Worktrees** give a thread its own copy of the project on its own Git branch, so several agents can work without touching each other's files.
- **Access levels** decide what an agent may do before it asks you: Ask, Accept edits, Auto or Full access.
- **Everything is stored on your Mac.** There is no Yokai account and no cloud sync. Other devices connect to your Mac over the local network.

## Before you start

- A Mac. Yokai is built and tested on macOS on Apple silicon; other systems are untested.
- At least one agent, installed and signed in. Yokai can do both for you.
- Git is optional. Changes, branches and worktrees need it.

## Quick start

1. [Install and start Yokai](install.md).
2. In **Settings → Providers**, choose an agent, then **Install** and **Sign in** ([Providers](providers.md)).
3. Add a project from the sidebar ([Projects](projects.md)).
4. Choose **New thread**, pick a model and send a message ([Threads](threads.md)).

## Every guide

### Start

- [Install and start](install.md): requirements, first launch, updating.
- [Frequently asked questions](faq.md): short answers, with links.
- [Troubleshooting](troubleshooting.md): what to do when something does not work.

### Everyday work

- [Projects](projects.md): folders, trust, working without a project.
- [Threads](threads.md): status, sorting, search, forks, switching agent, reconnecting, deleting.
- [Writing messages](composer.md): attachments, `@` files, `/` commands, skills, steering, queueing, Plan and Q&A modes.
- [Reading replies](replies.md): activity, changed files, diagrams, pages, pictures, find.
- [Access levels and approvals](access-levels.md): what agents may do, how to answer them.
- [Models, context and limits](models-and-usage.md): the model picker, effort, usage.
- [Subagents and background tasks](subagents.md)

### Beside the conversation

- [The side pane, Files and Summary](side-pane.md)
- [Changes and Git](changes-and-git.md): review, commit, push, branches, undo.
- [Worktrees](worktrees.md): isolated copies, merging and cleaning up.
- [Terminal](terminal.md)
- [Browser](browser.md): shared by you and your agents.
- [Pull requests on GitHub and GitLab](pull-requests.md): read, review with an agent, comment, approve, create.

### Agents and tools

- [Providers](providers.md): what each agent supports, side by side.
- [Claude Code](providers-claude.md) · [Codex](providers-codex.md) · [Grok Build](providers-grok.md) · [Cursor](providers-cursor.md) · [Local models](providers-local-models.md)
- [MCP servers](mcp-servers.md): connect Jira, databases and other tools.
- [Asking about Yokai](ask-about-yokai.md): agents can look things up in this guide.

### Make it yours

- [Settings](settings.md): every page and option.
- [Appearance and themes](appearance.md)
- [Keyboard shortcuts](keybindings.md)

### Other devices

- [Phones and browsers](devices.md)
- [Other Macs](machines.md): run threads there, move them between Macs.
- [Background service and the `yokai` command](cli.md)

### Your data

- [Data and privacy](data-and-privacy.md): what is stored, where, and what leaves your Mac.
