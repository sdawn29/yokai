# Troubleshooting

## An agent is not in the Model menu

Open **Settings → Providers**. It must be **Ready** and switched on. If it is installed but shows **Not installed**, choose its program under **Executable**.

## Yokai stays on the loading screen

The face with **Opening your threads** means that Yokai is still starting. It waits up to 10 seconds for another copy to finish, and after 30 seconds without an answer it says **Yokai could not start** and quits. If **Yokai is already running** appears, quit the other copy, or stop the [background service](cli.md), and open Yokai again.

## An agent will not start or answer

- Check that it works by itself in a terminal, with the same account.
- **Sign in** again in Settings.
- If a thread cannot reconnect, choose **Retry connection** or **Continue from transcript**.

Agents are started with your login shell's `PATH`, read once. If one needs a program you just installed or moved, such as `node`, restart Yokai.

## The agent asks too often, or not at all

Check the thread's [access level](access-levels.md). A level marked **· asks** is not available for that agent or model. Cursor follows its own configuration, and every agent has allow rules of its own.

## The setup script failed

The message above the box ends with the script's last lines. Your message is still there and no worktree was kept.

- Run the same commands in a terminal in the project folder. The script runs with `sh`, so aliases and functions from your shell profile do not work.
- It starts from the last commit, so files that are ignored or not committed are missing. Add ignored ones under **Files to copy**.
- Change the script in **Settings → Projects**, then send again.

## Everything waits

An approval, a question or a plan may be open. Threads that need you are at the top of their project with a question mark. Stop the response if you no longer want it.

## Changed files are missing from a reply

Grok Build and Cursor do not report files changed by shell commands. Look at **Uncommitted** in [Changes](changes-and-git.md).

## A reply has no Undo

[Undo](threads.md#undo-what-an-agent-changed) needs a copy of the files from before the turn. There is none when:

- The turn ran before Yokai had Undo, or changed no files that Git would show.
- The folder is your home folder, has over 50,000 files or 2 GB, or could not be copied in time. The turn then starts without a copy, after at most 10 seconds.
- A later turn has no copy. Undo never goes back past one.
- An undo can still be redone. **Redo** it, or send a message.

The copies leave out what `.gitignore` names, so adding large generated folders to it makes copying possible and faster.

## An MCP server has no tools

Choose **Test connection** in its menu. Then check:

- its secret is set, or that you are signed in
- its program is on your login shell's `PATH`, or use a full path
- it is on for this project and thread
- **Offer MCP tools to agents** is on

Then start a new thread if the tools still do not appear.

## No notifications

Use **Send test** in **Settings → General**. If nothing appears, allow Yokai in macOS System Settings. Check that **Do not disturb** is off there too. The sidebar options have the same switch.

## A phone cannot connect

- Both must be on the same network, and it must allow devices to reach each other. Guest networks often do not.
- Yokai must be running and the Mac awake.
- Make a new code: each works once, for 5 minutes.

## Git cannot push or pull

Yokai never asks for a Git password. Run the command it shows in the terminal to sign in, then try again.

## Pull requests do not show

The [tab](pull-requests.md) needs the project's first folder to be a Git repository whose `origin` is on GitHub or GitLab.

- **The gh tool is not installed**, or `glab`: install it with the command shown, then **Check again**.
- **Sign in to GitHub** or **GitLab**: run the command shown. A token that is only set in your shell, such as `GH_TOKEN`, is not used.
- The wrong host is asked for a company's own server: sign in to it with `gh auth login --hostname` if it is GitHub Enterprise.
- The tab is not in the **+** menu for a thread without a folder, or one that runs on another Mac.

## Yokai says it is already running

The desktop app and the [background service](cli.md) cannot run together. Quit one, or run `yokai uninstall`.

## Yokai does not update

**Settings → Data and support → Version** says why.

- **Yokai could not reach GitHub**: check your connection, then **Check for updates**.
- **The download stopped**, or is not the file that was published: **Try again**. The Yokai you have is not changed.
- **The new version could not be prepared**: download it from [Releases](https://github.com/sdawn29/yokai/releases) and replace the app in **Applications**.

## Yokai does not start after an update

If you downloaded the app, download it again and replace it in **Applications**. If you start it from source, install and build again, as in [Update Yokai](install.md#update-yokai).

## Report a problem

In **Settings → Data and support**, use **Copy diagnostics** and open the **Logs** folder.
