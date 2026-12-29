# Yokai documentation

| Folder | For | Answers |
|---|---|---|
| [`user/`](user/README.md) | People using Yokai | How do I do this, and what are the limits? |
| `internals/` | People changing Yokai | How is it built, and why? |
| `operations/` | People running the repository | Which command, and how do I check it? |
| `mocks/` | Designers | Interactive mocks, approved before a screen is built |

Agents in Yokai read the first three through the `yokai_docs` tool, so an answer about Yokai is only as good as these pages. See [Writing documentation](operations/documentation.md).

## User guide

Start at the [user guide](user/README.md), which lists every page.

## Internals

- [Product](internals/product.md): what Yokai is and is not.
- [Roadmap](internals/roadmap.md): scope, what is done and what comes next.
- [Architecture](internals/architecture.md): processes, data flow and storage.
- [Agent providers](internals/providers.md): the adapters for Claude, Codex, Grok, Cursor and local models.
- [Third-party tools](internals/mcp.md): the MCP runtime, its limits and MCP Apps.
- [Security](internals/security.md): credentials, IPC, processes, permissions and known limits.
- [Git](internals/git.md): how Yokai runs Git, and worktrees.
- [Workbench](internals/workbench.md): how each part of the interface behaves.
- [Design system](internals/design.md): type, spacing, color and shared components.
- [Git providers](internals/git-providers.md): GitHub and GitLab, and the Pull requests tab.
- [Decisions](internals/decisions.md): why it is this way, and what was verified.

## Operations

- [Development](operations/development.md): set up, run and find your way around.
- [Testing](operations/testing.md): what each check covers, and what was verified by hand.
- [Branches and releases](operations/releasing.md): from a pull request to a release, and signing at GitHub.
- [Download page](operations/site.md): build the public website and renew its version and pictures.
- [Writing documentation](operations/documentation.md): where a fact goes and how to write it.
