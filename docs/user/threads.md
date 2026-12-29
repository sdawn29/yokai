# Threads

A thread is one conversation with an agent. Threads are saved on your Mac and come back after a restart. There is no fixed limit on how many you keep.

## Start a thread

Press Cmd+N or choose **New thread**. Above the message box, choose:

- the **project**, or **No project**
- **where it runs**: Local, a [new worktree](worktrees.md) or a [paired Mac](machines.md)
- the **branch**

Pick a model below the box, then send your first message. The thread is created when you send.

Yokai names the thread from your first words. After the first reply, the agent can write a better title; that is one extra request, and **Settings → General → Thread titles** turns it off.

## What the icons mean

| Mark | Meaning |
|---|---|
| Question mark | Needs you: an approval, a question or a plan |
| Cross | Failed |
| Message | A new reply you have not read |
| Spinner | Working |
| None | Finished |

Hover over a row for the state in words, what the agent is doing, its branch and line counts.

## Organise the sidebar

Pinned threads come first. In a project, threads that need you are at the top, then failed ones, new replies, working ones and finished ones. Only the newest three finished threads show until you choose **Show N more**.

A thread's menu has **Send follow-up**, **Rename**, **Pin**, **Mark unread**, **Archive** and **Delete thread**, and **Remove worktree** when it has one. Archived threads are under **Archived** at the end.

**Sidebar options**, on the **Projects** heading, sorts by recent, sets the width, chooses how a hidden sidebar peeks, collapses every project, and turns alerts or **Do not disturb** on and off.

## Search

Cmd+K searches threads (including what was said in them), projects, files and actions. Narrow it with the filters, and pin a result with Cmd+P. To search inside the open thread, use [Find in thread](replies.md#find-in-a-thread).

## Switch agent or model

Between turns, open **Model** and choose another agent's model. The thread, its transcript and your draft stay. The new agent starts a **fresh session** and has not seen the conversation.

To give it the conversation, choose **Include it** above the message box. It goes with your next message, which is then marked **Conversation included**. **What is sent** lists what the agent gets:

- Messages, replies and proposed plans, as written. Long ones are cut short.
- In a long thread, a summary of the older messages, written by the new agent as extra requests. This can take up to two minutes and can be cancelled. If it fails, your message is not sent: choose **Try again** or **Send without it**.
- Names of attached files, not the files. Commands and tool output are left out.

Nothing earlier is sent unless you choose it. The choice is for one message, and is offered until the agent's first message. If you quit before that, use **Continue from transcript** instead.

## Fork a conversation

With Codex, Claude Code and Grok Build, a finished reply offers **Fork conversation**. It opens a new thread with everything up to that reply, at the Ask access level. Later messages stay in the original. Both threads use the **same files**: a fork does not create a branch or bring back earlier files. Cursor cannot fork.

## Reopen an old thread

Yokai reconnects to the agent's own session when you open the thread. You can type while it does.

- If it fails, choose **Retry connection**, or **Continue from transcript** to start a fresh session that is given your recent messages and replies.
- While continuing from the transcript you can also pick another agent.
- Yokai keeps the eight most recently used sessions connected. Older ones reconnect when opened.

When an agent runs out of context, your next message has it summarize the older part and go on in a fresh session. The full transcript stays in the thread.

## Send again

**Edit and resend** puts an earlier message back in the box. **Retry**, on the latest reply, sends the same message again. Neither undoes what the agent already did.

## Delete and export

**Delete thread** removes the messages from Yokai for good. It leaves project files alone, and does not remove the agent's own session history. Stop a running response first. A thread with a worktree always asks, and says what would be lost.

**Settings → Data and support** exports every thread as Markdown, one file each.
