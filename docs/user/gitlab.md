# GitLab merge requests

The **GitLab** tab shows a project's merge requests beside the thread. Other services, such as GitHub and Jira, connect as [MCP servers](mcp-servers.md).

## Set up

1. Install GitLab's command line tool:

   ```bash
   brew install glab
   ```

2. Sign in, naming your own host if it is not gitlab.com:

   ```bash
   glab auth login --hostname gitlab.com
   ```

3. Turn on **Settings → Tools → GitLab pane** and agree to the question.
4. Open a project whose Git remote is on GitLab, and choose **GitLab** from the side pane's **+** menu.

Yokai stores no GitLab token. It reads through `glab`, with your account's access.

## Read

The list shows the checked-out branch's request first, then **For review** and **Yours**, with pipelines, conflicts and comment counts.

A request has an **Overview**, with what is left before it can merge, its description and comments, and **Changes**, with its files and diffs.

## Review with an agent

On **Changes**, choose **Review with agent**, pick an agent and a model, and **Start review**. Yokai asks you before every run.

The agent reads a clean copy of the commit and lists findings by severity under their files. Nothing from the branch is run, and **nothing is posted to GitLab**. Edit or untick findings, then **Send to thread** puts the chosen ones in your message box. One review runs at a time, for up to 10 minutes.

The code is sent to the chosen agent's provider.

## Comment and approve

**Post comment** and **Approve** write to GitLab as you, and only when you press them. Approve asks first, and names the commit you read: if new commits arrived, read those and approve again. **Revoke approval** takes it back.

## Create a merge request

On a branch without one, choose **Create merge request**. Your agent drafts the title and description; change what you like, pick the target branch, and **Push and create**. Nothing leaves your Mac before that, except what the agent reads to write the draft.

Merging and closing are done in GitLab.
