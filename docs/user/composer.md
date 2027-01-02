# Writing messages

Enter sends and Shift+Enter starts a new line. A message of several lines uses the full width of the box, and past 8 lines **Expand message** makes the box taller. On a phone, Return starts a new line and the button sends. A message can hold 8,192 characters.

With an empty box, the Up Arrow brings back your earlier messages in this thread, and Down goes forward again.

## Attach files

Use **Attach files** in the **+** menu, paste, or drop files on the box. Claude Code, Codex, Grok Build and Cursor take images and text files.

- Up to 8 files and 8 MB in one message; a text file up to 256 KB.
- Large images are made smaller.
- Several lines copied from the [terminal](terminal.md#add-output-to-a-message) become a tile when you paste them. Cmd+Shift+V pastes them as text.
- Yokai keeps the name and size with the thread, not the file. Terminal output is the exception: its last 32,768 characters stay with the message. The thumbnail is gone after a restart, and a message with files has no **Retry**.

## Mention a file with @

Type `@` to list the project's files, changed ones first, and keep typing to narrow them. The agent is given the file's **path**, not its contents. Folders are not offered.

## Commands with /

Type `/` at the start of a message. Arrow keys move, Enter chooses and Escape closes.

| Command | Does |
|---|---|
| `/model` | Choose agent and model |
| `/effort`, `/context` | Choose how hard the model thinks or how much it reads, when it offers that |
| `/access` | Choose the [access level](access-levels.md) |
| `/plan` | Turn Plan mode on or off |
| `/tools` | Open the [MCP servers](mcp-servers.md) for this thread |
| `/project` | Choose a project, before the thread starts |
| `/new` | Start a thread |
| `/delete` | Delete this thread, after asking |

**Agent commands** in the same list are the ones your agent offers, and are sent to it as your message. The first time, the list can take a few seconds while the agent starts.

## Skills

Skills are `SKILL.md` files in `.agents/skills/<name>/` inside a project folder. Choosing one puts its text in your message, where you can edit it before sending.

Yokai reads files up to 16 KB, and the text must fit in one message. Names use lower-case letters, digits and hyphens.

## While the agent works

- **Stop** ends the response and keeps the text so far.
- **Steer** adds your message to the running turn. Codex, Claude Code and Grok Build support it, with text only. Cursor cannot be steered.
- **Queue** holds your message until the turn ends. After a stop or a failure it stays above the box, to edit or remove.
- **The card above the box** shows what needs you or what is going on, such as an error, a server to sign in to, a queued message or the agent's plan. With more than one, it shows the most pressing and **N more** opens the rest. A plan opens to its steps, with how many are done.

**Settings → General → A message sent during a turn** chooses between Steer and Queue. When an approval or a question is waiting, answer it first. A plan can be answered by [writing what to change](#plan-mode).

## Plan mode

Turn on **Plan mode** in the **+** menu to have the agent explore and propose a plan before it changes anything. All four agents offer it. Yokai approves nothing by itself while a plan is being made, and Codex runs read-only.

With Claude Code, Grok Build and Cursor the plan opens above your message:

- **Start** (Cmd+Enter), while the message is empty, accepts the plan.
- Write what to change and choose **Revise** (Enter) to send it back. Remove attached files first.
- **Stop** ends the turn.

With Codex the plan is in the reply. **Request changes** goes on planning, and **Implement plan** starts a normal turn at the thread's access level.

## Q&A mode

For Cursor only: its read-only mode, which answers without editing files or running commands. Cursor enforces this, not Yokai. It replaces Plan mode while on.

## Standing instructions

**Settings → Instructions** holds text sent to every agent with the first message of each session, and a reply style. Files such as `AGENTS.md` in your project still apply.
