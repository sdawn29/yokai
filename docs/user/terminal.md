# Terminal

Press Cmd+J, or choose **Terminal** from the side pane's **+** menu. It runs your own login shell in the thread's first project folder, its worktree, or its own folder when it has no project.

- Up to four terminals in a thread.
- A shell keeps running while you read another thread or close the pane. Recent output, up to 256 KB, is drawn again when you return.
- Closing a tab ends its shell, and asks first if a program is running.
- Quitting Yokai or deleting the thread ends its shells. After a restart the tabs return with new shells.
- Cmd+J inside the terminal goes back to the message box.
- **Run in a new terminal** on a `bash` block in a reply runs it at once. Read it first.
- The play button at the top of a thread runs one of the project's [actions](projects.md#set-up-an-environment), each in a new terminal.

**Agents cannot read or type into your terminals.** They run commands with their own tools. The project's [dev server](browser.md#run-the-projects-dev-server) is separate, and agents can read its output. To show an agent some output, copy it into a message.

A terminal needs a started thread: a new draft and a project page have none.

An address of this Mac in the output, such as `http://localhost:5173`, opens in the [browser](browser.md) beside the chat when you click it. Other links in the output do not open.

Font size, scrollback and the blinking cursor are in **Settings → Editor and terminal**.
