# Browser

A thread can hold web pages beside the chat, shared by you and your agent. Open one with Cmd+Option+O or from the side pane's **+** menu, then type an address. `localhost:5173` works as it is.

A `localhost` link in a reply, or an address of this Mac printed in the [terminal](terminal.md), opens here when you click it. If a tab already shows that address, you go to that tab. Links to websites open in your default browser.

**Page options** has **Add picture to message**, **Copy address**, **Open in default browser**, **Developer tools** and **Clear browsing data**. A thread holds up to eight tabs. They return after a restart, and each page loads again when you first show it. What you typed in a page and its Back history do not return.

## Run the project's dev server

The server button beside the address starts and stops your project's dev server, and shows whether it is running.

1. Choose **Set up dev server** and enter the command that starts the project, such as `pnpm dev`.
2. Choose **Save and start**. The page opens when the server prints its address.

The button then has **Open page**, **Show output**, **Restart** and **Stop**, and **Edit command** while the server is stopped. **Show output** opens a **Dev server** tab with what the server prints, where you can also type to it.

- All threads in a project use the same command. You can also change it in the project's [environment](projects.md#set-up-an-environment).
- Threads that run in **Local** share one server, so **Stop** and **Restart** affect them all. The menu says how many there are. Each [worktree](worktrees.md) has a server of its own.
- A worktree gets a free port in `$PORT`, so its server can run beside the others. Many servers read it by themselves. For one that takes a flag, use a command such as `pnpm dev --port ${PORT:-5173}`, which also works in Local, where `$PORT` is not set.
- The command runs with `sh` in the thread's first project folder, with your login shell's `PATH`.
- **Failed** means that the server ended with an error. Yokai does not start it again by itself.
- **Add output to message** in the menu puts the latest output of a running server in your message. Some servers, such as Vite, explain a mistake in the code only there.
- When it has failed, **Add to message** puts its command, exit code and latest output in your message. See [Send errors to an agent](#send-errors-to-an-agent).
- Closing the output tab, the page or the thread leaves it running. It stops when you quit Yokai, remove its worktree, remove the command, or delete the last thread that uses it.

To run several servers, use a command that starts them all, or a [terminal](terminal.md) for the others. Threads without a project have no server button.

## Try a page at another screen size

**Page options → Page size** shows the page as wide as a **Phone** (390 by 844), a **Tablet** (820 by 1180) or a **Desktop** window (1440 by 900). **Rotate** turns a phone or tablet on its side, and **Fit to pane** goes back. A page too wide for the pane is drawn smaller.

A phone and a tablet also have touch: your clicks touch the page and nothing hovers. The site is told that it is Chrome on Android. If a site chooses its layout as it loads, reload it after changing the size. As on a real phone, a page without a viewport tag is laid out 980 wide and drawn small. It is still Yokai's browser, so check in Safari on a real iPhone what must work there.

Each tab keeps its own size until Yokai quits.

## Show an agent part of a page

Choose **Pick an element**, then click part of the page. It goes into your message with a picture, its place in the page and its HTML, so you can write "make this bigger". Escape or **Cancel** stops.

- The page does not get the click, so nothing on it is pressed.
- Values of password and hidden fields are left out. Other text in the element is sent, so look at what you pick.
- It works with the mouse only, not inside an embedded page, and not while an agent is using the page.

## Send errors to an agent

When something goes wrong in a page, a red count shows beside the address. Click it to see the errors: what the page logged as an error, and its requests that failed. **+** adds one to your message, and you can add several. **Add all to message** adds the whole list.

- Nothing is sent until you send the message. Click the attachment to read all of it, and edit it to take out anything secret.
- Errors from the same page address share one attachment. **+** keeps your edits to it; **Add all to message** replaces it with the current list.
- The same error counts once and says how many times it happened. The last 50 are kept, and warnings are left out. The list starts again when the page reloads or another one opens. With Vite, errors in a file also go once a fixed version of it is in the page.
- For a request you see its address and how it ended, not its contents. On websites, the part of an address after `?` is left out, but what a page logs is shown as it is.

## Let an agent use it

Claude Code, Codex, Grok Build and Cursor can open, read, click, type, scroll, change the page size, take pictures, and read the console and the page's network requests. Ask, for example, to check a page or try your local server.

- It can see which requests failed and with what status, but not their contents. On websites, the part of an address after `?` is left out.
- You see what it does, with a pointer where it clicks.
- **Take over** pauses the agent so you can use the page, and **Hand back** lets it go on. After 45 seconds the agent is told you have the page.
- A new website is asked about once in each thread, with **Allow in this thread**. Pages on this Mac are not asked about, and [Full access](access-levels.md) asks about none.
- An agent may use the browser 100 times in one turn.

**On a site where you are signed in, the agent acts as you.** It is told to ask before spending, sending, publishing or deleting, but that is an instruction, not a lock.

## Let an agent use the dev server

The same agents can read the dev server's state and its latest output, for example to find a build error after an edit. That is not asked about. What the server prints goes to the agent's provider, so it should not print secrets.

They can also start or restart it, with the command you saved and no other. That is approved like any [command](access-levels.md): it is asked about unless the thread has Full access. They cannot change the command, stop the server or read your terminals.

## Sign-ins

The browser has its own cookies, separate from Chrome or Safari, and nothing is imported. Sign-ins last across threads and restarts until **Clear browsing data**.

## Limits

- Pages cannot download or upload files, or use the camera, microphone, location or notifications.
- Sign-ins that need a popup window may not finish.
- It is only in the desktop app: phones, threads on another Mac and the [background service](cli.md) have no browser and no server button.
