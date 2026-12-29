# Access levels and approvals

The access level decides what an agent may do before it asks you. Set it beside the model, with `/access`, or for new threads in **Settings → Permissions**.

| Level | Edits inside the project | Commands and anything else |
|---|---|---|
| **Ask** | asks | asks |
| **Accept edits** | approved | asks |
| **Auto** | the agent decides | the agent decides |
| **Full access** | approved | approved |

You can change the level before the first message and between turns. New threads start at Ask unless you change the default, and a fork always starts at Ask.

## Good to know

- **Full access is wide.** It covers files outside the project and the network, including when something the agent read told it to act. It cannot be a default, and it ends when Yokai quits.
- **Accept edits still asks** about `.git`, `.claude`, `.codex`, `.cursor`, `.grok`, `.agents` and `.mcp.json`, so an agent cannot widen its own permissions.
- **Auto is the agent's own judgement**, not Yokai's. Cursor has no Auto.
- **· asks** after a level means the agent, model or a managed setting cannot give it, so the thread asks instead.
- Plans, questions and MCP tool calls are shown to you **at every level**.

## What Yokai cannot stop

Yokai can only answer what an agent sends. Each agent also applies its own rules and runs some harmless commands, such as reading a file, without asking. Grok Build runs `mkdir` and `touch` that way. Cursor edits project files without asking at any level, and follows its own configuration for commands.

Access levels are not a sandbox.

## Answer an approval

A card takes the place of the message box, showing the command, the changed lines or the arguments. **Full request** shows exactly what arrived.

- **Allow once** (Cmd+Enter) allows this request only.
- **Deny** (Escape) refuses it.
- **Allow all edits**, on a file edit, also switches the thread to Accept edits.

If you were writing a message, the card takes the focus and your draft comes back afterwards. It ignores answers until you stop typing for a moment, so a key meant for your message cannot answer it. If you were working elsewhere, click the card before using its keys. A [plan](composer.md#plan-mode) is reviewed above the message instead. A request too large to show is refused.

Approvals and questions expire after 10 minutes. **Settings → Permissions** can make that 30 minutes or an hour.

## Answer a question

Agents can ask you to choose. Pick an option with 1 to 9, or write your own under **Something else**. **Skip** lets the agent carry on. Answers are saved with the thread, so do not type secrets.

## Get told

**Settings → General → Notifications** sets when Yokai notifies you, plays a sound and counts waiting threads on the Dock icon.

Trusting a folder is a separate question: see [Trust a folder](projects.md#trust-a-folder).
