# Subagents and background tasks

Agents can hand work to subagents or leave a command running. Open the **Subagents** tab from the side pane's **+** menu, or **Open** on the status card above the message box. The tab opens by itself when a subagent starts.

Running work comes first, then **Done**. Each subagent shows its task, its progress and its result. Codex gives a name but not the task, and a subagent it uses again gets a new card.

| Agent | What it reports |
|---|---|
| Codex, Grok Build | Subagents and background commands |
| Claude Code | Background shells and subagents |
| Cursor | Subagents, with every step and a transcript; no Stop button of their own |

- **Stop** on a card stops that work alone. **Stop response** stops the turn.
- A background command can go on after the agent finishes replying.
- A subagent's approvals appear in the same thread, marked as a subagent's.
- After a restart, work that was running shows as **Disconnected** and cannot be stopped from Yokai.
