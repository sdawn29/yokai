# Threads

A thread is one conversation with an agent. Threads are saved on your Mac and come back after a restart. There is no fixed limit on how many you keep.

## Start a thread

Press Cmd+N or choose **New thread**. Above the message box, choose:

- the **project**, or **No project**
- **where it runs**: Local, a [new worktree](worktrees.md) or a [paired Mac](machines.md)
- the **branch**

Pick a model below the box, then send your first message. The thread is created when you send.

To start several, press Cmd+Enter or choose **Start and write another** instead of sending. The thread starts, the box empties and you stay on the page. **Open** above the box goes to the thread you just started. The access level goes back to your default for the next one.

Yokai names the thread from your first words. After the first reply, the agent can write a better title; that is one extra request, and **Settings → General → Thread titles** turns it off.

### Pick up what was left open

Under the box, **Pick up** lists what the project was left with:

- Threads that need you. Choosing one opens it.
- The dev server, when it stopped by itself. This is the one of the project's own folder, not of a worktree.
- Your own open pull requests or merge requests whose checks failed, up to three in a project. This needs the same [sign-in](pull-requests.md) as the Pull requests tab.
- Changes you have not committed, with their line counts. The counts are left out when there are too many files to read, or one that is not text.

Choosing any of the last three writes a message for you to change. Nothing is sent until you send it, and it is set to run in Local, where the changes are. In an empty box, Down goes into the list and Up comes back.

With **No project**, the list covers the five projects you worked in last, and choosing something also chooses its project. It shows at most eight things, and is not there when nothing is open, while you write, on a phone, or when the thread will run on a paired Mac.

## What the icons mean

| Mark | Meaning |
|---|---|
| Question mark | Needs you: an approval, a question or a plan |
| Cross | Failed |
| Message | A new reply you have not read |
| Spinner | Working |
| None | Finished |

Hover over a row for the state in words, what the agent is doing, its branch and line counts.

A pull request icon with a number at the end of a row means the thread opened that many. See [Follow a thread's requests](pull-requests.md#follow-a-threads-requests).

## Organise the sidebar

Pinned threads come first. In a project, threads that need you are at the top, then failed ones, new replies, working ones and finished ones. Only the newest three finished threads show until you choose **Show N more**.

A thread's menu has **Send follow-up**, **Rename**, **Pin**, **Mark unread**, **Archive** and **Delete thread**, and **Remove worktree** when it has one. Archived threads are under **Archived** at the end.

**Sidebar options**, on the **Projects** heading, sorts by recent, sets the width, chooses how a hidden sidebar peeks, collapses every project, and turns alerts or **Do not disturb** on and off.

## Search

Cmd+K searches threads (including what was said in them), projects, files and actions. Narrow it with the filters, and pin a result with Cmd+P. To search inside the open thread, use [Find in thread](replies.md#find-in-a-thread).

## Let an agent read other threads

Ask something like "How did we fix the rounding last week?" and the agent can look it up in the project's other threads, whichever agent they were with. It can list them, search what was said, and read one.

Yokai does not ask first, at any [access level](access-levels.md). Each time, the reply shows what was listed, searched for or read.

- What the agent reads goes to its own provider, also from threads you had with another agent.
- It gets messages, replies, proposed plans, the names of attached files and the paths of changed files. Reasoning, commands and their output are left out.
- Archived threads can be found and read too.
- It cannot reach threads of another project, threads with no project, or those on a paired Mac. Nor can it change, start or write in a thread this way.

Every agent in a project has this, except [local models](providers-local-models.md).

## Switch agent or model

Between turns, open **Model** and choose another agent's model. The thread, its transcript and your draft stay. The new agent starts a **fresh session** and has not seen the conversation.

To give it the conversation, choose **Include it** above the message box. It goes with your next message, which is then marked **Conversation included**. **What is sent** lists what the agent gets:

- Messages, replies and proposed plans, as written. Long ones are cut short.
- In a long thread, a summary of the older messages, written by the new agent as extra requests. This can take up to two minutes and can be cancelled. If it fails, your message is not sent: choose **Try again** or **Send without it**.
- Names of attached files, not the files. Commands and tool output are left out.

Nothing earlier is sent unless you choose it. The choice is for one message, and is offered until the agent's first message. If you quit before that, use **Continue from transcript** instead.

## Fork a conversation

With Codex, Claude Code and Grok Build, a finished reply offers **Fork conversation**. It opens a new thread with everything up to that reply, at the Ask access level. Later messages stay in the original. Both threads use the **same files**: a fork does not create a branch or bring back earlier files. To do that, use [Undo](#undo-what-an-agent-changed) in either one, which changes the files of both. Cursor cannot fork.

## Reopen an old thread

Yokai reconnects to the agent's own session when you open the thread. You can type while it does.

- If it fails, choose **Retry connection**, or **Continue from transcript** to start a fresh session that is given your recent messages and replies.
- While continuing from the transcript you can also pick another agent.
- Yokai keeps the eight most recently used sessions connected. Older ones reconnect when opened.

When an agent runs out of context, your next message has it summarize the older part and go on in a fresh session. The full transcript stays in the thread.

## Send again

**Edit and resend** puts an earlier message back in the box. **Retry**, on the latest reply, sends the same message again. Neither undoes what the agent already did. To put its files back first, use [Undo](#undo-what-an-agent-changed).

## Undo what an agent changed

**Undo**, on the **Changed files** card under a reply, puts files back to how they were before that turn. On an earlier reply it is **Undo from here**, and undoes the later turns too. The conversation stays, and the agent is told with your next message.

A dialog lists each file and what happens to it. Untick what you want to keep. A file that you, or another thread, changed since starts unticked. If one file cannot be written, none is changed.

**Redo** on the same card brings the changes back, until you send your next message. It leaves everything alone if one of the files was changed after the undo. While you can redo, no other turn can be undone.

What it does not cover:

- Anything a command did outside the thread's files, such as a package install, a database or a push. The dialog says when commands ran.
- Commits and branches. Undo changes files only. See [Changes and Git](changes-and-git.md#undo).
- Files Git ignores, such as `.env` and `node_modules`, and repositories inside the project's folders.
- Files over 10 MB. They are listed as **Can't be undone**.
- Edits you make while the agent works. They count as part of its turn, so check the list.

Undo waits until no agent is working in the folder. If a reply has no **Undo**, see [Troubleshooting](troubleshooting.md#a-reply-has-no-undo).

## Delete and export

**Delete thread** removes the messages from Yokai for good. It leaves project files alone, and does not remove the agent's own session history. Stop a running response first. A thread with a worktree always asks, and says what would be lost.

**Settings → Data and support** exports every thread as Markdown, one file each.
