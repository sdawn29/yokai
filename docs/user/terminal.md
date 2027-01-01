# Terminal

Press Cmd+J, or choose **Terminal** from the side pane's **+** menu. It runs your own login shell in the thread's first project folder, its worktree, or its own folder when it has no project.

- Up to four terminals in a thread.
- A shell keeps running while you read another thread or close the pane. Recent output, up to 256 KB, is drawn again when you return.
- Closing a tab ends its shell, and asks first if a program is running.
- Quitting Yokai or deleting the thread ends its shells. After a restart the tabs return with new shells.
- A tab is named after the program running in it, such as `pnpm dev`, and is **Terminal** again when that ends. A shell that ended with an error has a red mark.
- When a shell ends, **Restart** starts it again. If one cannot start, **Try again** does.
- Cmd+J inside the terminal goes back to the message box.
- **Run in a new terminal** on a `bash` block in a reply runs it at once. Read it first.
- The play button at the top of a thread runs one of the project's [actions](projects.md#set-up-an-environment), each in a new terminal.

## Ask about an error

When a command fails, a line under the output says which one and its exit code. **Explain** or **Fix** puts its output and a few words in the message box. **Nothing is sent until you send it**, so you can add to the words, or press the output's tile to edit or remove what should not go. What you had already written stays.

- Stopping a command with Ctrl+C is not a failure.
- An error from a program that keeps running, such as a dev server, does not bring up the line. Select it and add it yourself.
- It works in zsh, the Mac's own shell, and in bash 4.4 or newer. The bash that comes with macOS is older. There, and in other shells, there is no line and tabs are not named, but everything else works.

## Add output to a message

- **Add output to message**, at the top right of the terminal, takes the last 20 lines. With text selected it is **Add selection to message**.
- Or copy it and paste it in the message box. Several lines become a tile; one line is pasted as text. Cmd+Shift+V always pastes text.

Claude Code, Codex, Grok Build and Cursor take output this way. The message you sent shows its last lines, and opens to show the rest. It is [saved with the thread](data-and-privacy.md).

**Agents cannot read or type into your terminals.** They get only the output you send, and run commands with their own tools. The project's [dev server](browser.md#run-the-projects-dev-server) is separate, and agents can read its output.

## Find, copy and clear

- **Find in terminal** (Cmd+F on a Mac) searches everything the terminal keeps. Enter goes to the next match, Shift+Enter to the one before, and Escape closes it.
- With text selected, **Copy selection** takes its place.
- To copy text as soon as you select it with the mouse, turn on **Copy on select** in Settings.
- **Terminal options** has **Copy all output**, **Clear** and **Terminal settings**. Clear removes the output for good, and leaves a running program alone.

## Links and limits

A terminal needs a started thread: a new draft and a project page have none.

A path of a file in the thread's folders, such as `src/total.ts:12`, opens in [Files](side-pane.md) at that line when you click it. A path outside those folders does not open.

An address of this Mac in the output, such as `http://localhost:5173`, opens in the [browser](browser.md) beside the chat when you click it. Other links in the output do not open.

Font size, scrollback, the cursor's shape and blink, **Copy on select** and **Use Option as Meta** (for shell and editor shortcuts; Option then no longer types special characters) are in **Settings → Editor and terminal**. The font is the **Code font** in **Settings → Appearance**.
