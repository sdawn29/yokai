# Models, context and limits

## Choose a model

Open **Model** under the message box, or press Cmd+Shift+M. Agents are on the left and the chosen agent's models on the right. Search covers every agent.

Only agents that are set up and turned on are listed. **Add providers** opens Settings to add more. The list comes from your own account with each agent.

A model with settings shows them beside the list. **Effort** sets how hard it thinks, lowest first. **Context** sets how much it reads, when the agent offers it. Choose **Use model** to apply.

Set the model and effort new threads start with in **Settings → New threads**.

Changing agent in a thread starts a fresh session: see [Switch agent or model](threads.md#switch-agent-or-model).

## Context

The small circle before the model shows how much context is used. It starts empty and fills, turning amber at 80% and red at 95%. It opens **Usage**.

**Usage** at the foot of the [Summary](side-pane.md#summary) card is one line until you open it, or until something reaches 80%. Open, it shows what fills the context. Claude Code names each part. Codex reports only what was cached, new or written. Other agents show a plain bar.

When the context runs out, your next message starts a fresh session with a summary. The transcript is kept.

## Plan limits

For a Claude or ChatGPT plan, **Usage** also shows how much of the 5-hour and weekly limits is used and when they reset. They belong to your account, so every thread of that agent shows the same numbers. An API key has none, and Grok Build and Cursor do not report them.

Yokai warns once from 80%. At 100% it says when the limit resets and offers **Switch agent**. Your draft stays.

Yokai shows only what the agent reports. It estimates nothing.
