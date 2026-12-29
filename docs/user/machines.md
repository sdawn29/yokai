# Other Macs

Run threads on another Mac from this one, on the same network.

## Pair a Mac

**Over SSH**: choose **Settings → Devices → Add machine → Over SSH** and enter its address, such as `name@mac-mini.local`. This works only when Yokai here runs [from its source folder](install.md#start-from-source). It copies that source there, builds it, starts it in the background and pairs. The other Mac needs Remote Login, SSH key sign-in from this Mac, Node.js 24.14.1 or newer, pnpm and someone logged in.

**By hand**: on the other Mac, [start the background service](cli.md), run `yokai pair`, and paste the link it prints for a Mac into **Add machine** here. Treat that link as a key: take it only from that Mac's own screen.

## Run a thread there

For a new thread, choose the Mac where the thread runs. Projects are matched by their Git remote address, not by path. If the project is missing, Yokai offers to clone it into `~/Developer`.

The agent, files, Git and terminal are all the other Mac's, with the accounts signed in there. Not available there yet: the browser and **Open pull request**.

If the connection drops, Yokai tries again, then shows the thread as **Offline**. The agent goes on working. Titles are kept here; conversations are read from the other Mac.

## Move a thread

**Continue on** in a thread's menu moves it to another Mac, in either direction.

- It takes the conversation, unpushed commits and uncommitted files into a new worktree there.
- Files Git ignores, such as `.env`, are not included. Other untracked files are.
- Only the first folder's repository moves, up to 6 MB. Submodules and Git LFS files are not included.
- The agent starts a fresh session from the transcript, and the thread here becomes read-only.
- It must be a project thread with nothing running.

## Good to know

- Pairing lets this Mac do anything on the other one that its owner can.
- Keep both on the same version of Yokai. An older one may not understand a newer one.
- Removing a machine here forgets it. Remove this Mac there as well.
