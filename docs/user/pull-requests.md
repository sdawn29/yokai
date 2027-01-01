# Pull requests on GitHub and GitLab

The **Pull requests** tab shows a project's GitHub pull requests or GitLab merge requests beside the thread. You can read them, have an agent review one, comment, approve, merge, and create a new one from your branch.

## Set up

Yokai reads GitHub through GitHub's own command line tool, `gh`, and GitLab through `glab`. Nothing has to be turned on in Yokai.

For GitHub:

```bash
brew install gh
```

```bash
gh auth login --hostname github.com
```

For GitLab:

```bash
brew install glab
```

```bash
glab auth login --hostname gitlab.com
```

Name your company's own host if you use one. Then open a project whose `origin` remote is on GitHub or GitLab, and choose **Pull requests** from the side pane's **+** menu. If a tool or a sign-in is missing, the tab shows the command to run and **Check again**. **Settings → Git → Accounts** shows the same for github.com and gitlab.com.

Yokai stores no token. It uses the account you signed in to the tool with, and what that account may do.

## Which host is used

- Only the `origin` remote of the project's first folder counts.
- github.com, gitlab.com, and hosts with `github` or `gitlab` in their name are recognized. Any other host is GitHub if `gh` is signed in to it, and GitLab otherwise.
- Bitbucket, Azure DevOps and Codeberg are not supported.
- In a fork, the tab shows the fork's own requests, not those of the project it was forked from.

## Read

The list shows the checked-out branch's request first, then **For review** and **Yours**, with checks and comment counts. It holds the newest 200 open requests.

A request has an **Overview**, with what is left before it can merge, its description and comments, and **Changes**, with its files and diffs. The first 100 files are shown. On GitHub the newest 100 comments, reviews and code threads are read.

## Review with an agent

On **Changes**, choose **Review with agent**, pick an agent and a model, and **Start review**. Yokai asks you before every run.

The agent reads a clean copy of the commit and lists findings by severity under their files. Nothing from the branch is run, and **nothing is posted**. Edit or untick findings, then **Send to thread** puts the chosen ones in your message box. One review runs at a time, for up to 10 minutes.

The code is sent to the chosen agent's provider.

## Comment and approve

**Post comment** and **Approve** write to the host as you, and only when you press them. Approve asks first, and approves the commit you read: if new commits arrived, read those and approve again.

On GitLab, **Revoke approval** takes it back. GitHub offers no way to take back your own approval, so Yokai has no button for it.

If the host does not answer, Yokai says that the comment or approval may have gone through. Check before you try again.

## Merge

**Merge** is at the bottom of an open request. When it cannot be pressed, the text beside it says why, such as **2 things left** or **Waiting for required checks**; the Overview lists what is in the way.

It opens a dialog that shows what is merged and asks:

- **How**: the methods the project allows, such as squash, a merge commit or a rebase.
- **Commit title** and **Description**, when squashing.
- **Delete branch after merging**: the branch on the host. Your local branch stays. If the project always deletes it, the dialog only says so.

**Settings → Git → Pull requests** sets the method and the branch choice it starts with. A method the project does not allow is passed over for the project's own.

Nothing is merged until you choose **Merge** in the dialog. It merges the commit you read: if new commits arrived, nothing is merged and you are asked to read them first. If the host does not answer, choose **Check again** before you retry.

- You need write access to the project.
- When not every check has passed but the target branch does not require them, you can still merge, and the dialog says so.
- A branch that merges through a queue has **Open in browser** instead. Yokai does not add to a queue or merge later by itself.

Closing a request without merging is done on GitHub or GitLab.

## Follow a thread's requests

A thread that opened a pull request has a pull request icon at the end of its row in the sidebar, with the number of requests it opened. The color follows the most urgent one:

| Color | Most urgent request |
|---|---|
| Red | A check failed |
| Green | Ready to merge |
| Blue | Checks are running |
| Gray | In review, a draft, merged or closed |

Point at the icon to list them all with their state, and choose one to open it beside the thread. Pressing the icon opens the most urgent.

Yokai finds a request when the agent ran `gh pr create` or `glab mr create`, when it used an MCP tool that creates one, and when you used **Create pull request** in the thread. In a [worktree](worktrees.md) it also finds one you opened yourself from the thread's branch, up to a day after the last reply. A request opened by a subagent, or in a project folder other than the first, is not found.

Yokai asks the host again every minute while checks run and every five minutes otherwise, until the request is merged or closed. Archived threads are not asked about. The icon is not shown on a phone, and a thread on a [paired Mac](machines.md) opens its requests in your browser.

## Create a pull request

On a branch without a request, choose **Create pull request**, or **Create merge request** on GitLab. Your agent drafts the title and description, or they come from your newest commit if you turn **Agent writes the title and description** off in **Settings → Git**. Change what you like, pick the target branch, and choose **Push and create**. Nothing leaves your Mac before that, except what the agent reads to write the draft.

Fetching a request's commits and pushing your branch run your own Git with this project's hooks, so Yokai asks you to [trust the folder](projects.md#trust-a-folder) first.
