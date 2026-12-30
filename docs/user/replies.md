# Reading replies

## What the agent did

Tool calls appear where they happened, folded into one line such as **Edited 2 files, ran 1 command, used Jira**. What changed comes first, and at most three things are named. Open a line for a card that lists each call, then open a call for its files, command, output or diff. Reasoning shows only when the agent reports it.

Rows read the same for every agent: what it did, to what, where, and what came back, such as **Searched for** `shared.db` in src, 2 matches. A failed call shows its reason. Reads, searches and listings in a row fold into one row, as do three or more edits, commands or tool calls. Open the row to see each one.

Not every agent reports results, so some rows have none. A command shows the last line it printed. A tool Yokai does not know, and calls in threads from before this wording, show the agent's own title.

A turn keeps its last 200 calls. Raw input and output are cut at 32,768 characters each.

## Changed files

**Changed files** under a reply lists what that turn changed. **View changes** opens the diffs in [Changes](changes-and-git.md).

What it covers depends on the agent. Codex reports its whole patch. Grok Build and Cursor report only their edit tools, so files changed by a shell command are missing. **Uncommitted** in the Changes tab always shows what is really on disk.

## Formatting

Replies render Markdown with tables, callouts, math and highlighted code.

- A `bash` block has **Run in a new terminal**. It runs at once, so read it first.
- A `mermaid` block is drawn as a diagram when the reply ends. Zoom, pan, or choose **Expand diagram**.
- A link to a file opens it in **Files** at its line.
- A `localhost` link opens in the [browser](browser.md) beside the chat, and a link to a website in your default browser.
- A link to one of the project's own [pull requests](pull-requests.md) shows its title and number. Hover for its state and branches; it opens in the **Pull requests** tab. A link with words of its own keeps them. One from another project stays an address and opens in your browser.
- A picture from the project shows in place. One from the web waits for **Load picture**.

## Pages and charts

Ask an agent to draw a chart, a mockup or a small interactive tool and it can show one inside the reply, with Yokai's `show_html` tool.

- Pages are sandboxed and load nothing from the network or your disk.
- **Code / Preview** shows the source, **Expand page** opens it large, and a tall page has **Show full page**.
- A button in a page can put text in your message box. It never sends it.
- A reply holds up to four pages.

A Claude Code older than 2.1.326 cannot be given Yokai's tools.

MCP servers can bring pages of their own; see [MCP Apps](mcp-servers.md#mcp-apps).

## Generated pictures

A picture an agent makes shows under the reply. Yokai keeps the path, not the picture, so it disappears if the file is deleted.

## Find in a thread

Press Cmd+F. It searches messages and replies, not tool activity, plans or pages. Enter and Shift+Enter move between matches.

## Copy

**Copy reply** and **Copy message** appear when you point at a message. Cmd+Shift+C copies the last reply.
