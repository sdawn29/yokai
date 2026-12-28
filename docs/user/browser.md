# Browser

A thread can hold web pages beside the chat, shared by you and your agent. Open one with Cmd+Option+O or from the side pane's **+** menu, then type an address. `localhost:5173` works as it is.

**Page options** has **Add picture to message**, **Copy address**, **Open in default browser**, **Developer tools** and **Clear browsing data**. A thread holds up to eight tabs. They are empty after a restart.

## Let an agent use it

Claude Code, Codex, Grok Build and Cursor can open, read, click, type, scroll, take pictures and read the console. Ask, for example, to check a page or try your local server.

- You see what it does, with a pointer where it clicks.
- **Take over** pauses the agent so you can use the page, and **Hand back** lets it go on. After 45 seconds the agent is told you have the page.
- A new website is asked about once in each thread, with **Allow in this thread**. Pages on this Mac are not asked about, and [Full access](access-levels.md) asks about none.
- An agent may use the browser 100 times in one turn.

**On a site where you are signed in, the agent acts as you.** It is told to ask before spending, sending, publishing or deleting, but that is an instruction, not a lock.

## Sign-ins

The browser has its own cookies, separate from Chrome or Safari, and nothing is imported. Sign-ins last across threads and restarts until **Clear browsing data**.

## Limits

- Pages cannot download or upload files, or use the camera, microphone, location or notifications.
- Sign-ins that need a popup window may not finish.
- It is only in the desktop app: phones, threads on another Mac and the [background service](cli.md) have no browser.
