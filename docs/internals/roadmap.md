# Roadmap

What is built, what is missing and what comes later. The reasons are in [Decisions](decisions.md).

## Direction

Third-party tools connect over [MCP](mcp.md). GitHub and GitLab are [built in](git-providers.md) behind one interface. There is no extension system. Work goes one vertical slice at a time.

## Built

| Area | State |
|---|---|
| Workbench | Electron desktop app with threads, projects, Files, Changes, Terminal, a live [browser](architecture.md#browser) shared with agents, and the project's [dev server](architecture.md#dev-server) |
| Agents | Claude Code through the Claude Agent SDK, Codex through App Server, Grok Build and Cursor through ACP v1. Completed sessions resume after a restart when the agent kept them and the folders still match |
| Undo | Files put back to [before a turn](architecture.md#undoing-a-turn), and brought back |
| Tools | MCP servers through one session registry, shared by all agents, with approval for each call |
| Other threads | An agent can list, search and read the [other threads](../user/threads.md#let-an-agent-read-other-threads) of its project |
| Local models | Ollama and LM Studio behind a bounded native loop. [Turned off](../user/providers-local-models.md) in the app |
| Pull requests | Read, review with an agent, comment, approve, merge, push and create on GitHub and GitLab, with each thread's requests in the sidebar |
| Skills | Found in a project and inserted into the draft |
| Service | The backend runs in [its own process](architecture.md#service), started and restarted by the desktop app, or headless |
| Remote access | Phones and other Macs on the local network, [paired by QR code](architecture.md#remote-access) |

## Gaps

- **Platforms:** macOS only. Linux is the next one for the service. The [packaged app](../operations/development.md#package-the-app) is for Apple silicon only, and so are [its updates](architecture.md#updating-yokai).
- **Pull requests:** the `upstream` of a fork, a second folder of a project, replying to or resolving a thread, closing, merge queues and merging later. A thread's requests are not shown on a phone, and those of a thread on a paired Mac open in the browser. The built-in GitHub and GitLab versions are tested with fake tools only.
- **Browser:** not available to local models or paired devices, and has no file uploads.
- **Dev server:** one command for each project, and no button on a phone or for a thread on a paired Mac.
- **Setting up a Mac over SSH** needs the source folder, so a packaged app cannot do it.
- **Phone:** files, Changes, Git and the terminal, and parts of the native-style layout, have not all been tried on a real phone. Sign-in and tokens have not been tried on a headless Mac.

## Later

Manual workflows, a scheduler, triggers, stronger isolation and distribution. Durable workflow runs and webhook security have to be designed before any unattended action is allowed.
