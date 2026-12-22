# GitLab merge requests, part 3: act

Status: draft for approval. Look: the approved mock, `docs/mocks/gitlab-mr-pane.html`.

## Intent

Comment on, approve and create merge requests from the GitLab tab, without leaving the thread. When creating, your agent writes the title and description.

## Goals

- Nothing is written to GitLab unless you press the button that says so.
- Your typed text is never lost when GitLab refuses it.
- The core gains one generic capability, a text draft. GitLab stays in the extension.

## Not in scope

Posting review findings to GitLab, replies to a single thread, merging, closing or editing a request, forks, GitHub, and sending a failed job or a comment to the thread.

## Approaches

How the title and description are written:

| | Gets | Costs |
| --- | --- | --- |
| From commit messages | No core change | Only as good as the commits |
| **Your agent (chosen)** | A description of the change | A new extension call |
| Blank | Nothing to build | You type everything |

How the extension reaches the agent:

1. **A new `agents.write` call over the commit message path (chosen).** That path already runs an agent once, with no tools, in an empty folder.
2. **Reuse `agents.review`.** It checks out code and demands findings, so it is the wrong shape.
3. **Put a request in the thread's message box.** No core change, but you would copy the answer into the form by hand.

## Comment and approve

- **Comments** tab: a **Comment** field and **Post comment**. If GitLab refuses, a line says so and the text stays.
- **Approve** on an open request that is not yours, with a confirmation: "Your approval is posted on GitLab, where others can see it." It becomes **Revoke approval** once you have approved.
- The approval names the commit you were shown, so GitLab refuses it if new commits arrived. The screen then says to refresh.
- If a write times out, the screen says it may have gone through and to check before trying again. Nothing retries by itself.

## Create

- **Create merge request** appears when the checked out branch has no open request and is not the default branch.
- Form: target branch (default branch first), title, description, **Mark as draft**, **Cancel** and **Push and create**.
- A line says how many commits are not pushed. Uncommitted changes are not included.
- **Push and create** pushes the branch to `origin`, never by force, then creates the request and opens it. A refused push or request keeps your text. A second press while it runs does nothing.

## Drafting

- Opening the form starts the draft. The screen shows "Your agent is writing the title and description", then fills both fields.
- The extension sends the commit messages and the diff against the target, cut to fit.
- The answer is read as a title line, a blank line and the description.
- If there is no agent, or it fails or takes too long, the fields are filled from the newest commit and a line says why.
- A draft is written once. Changing the target does not rewrite it.
- The draft and what you typed are kept per project and branch while Yokai runs. **Cancel** stops the draft and discards both.
- A branch with no commits beyond the target says there is nothing to request.
- Drafting, pushing and creating run in the background and redraw the screen, since each can outlast a view action.

## What the core gains

`context.agents.write({ instructions }, signal)` returns text.

- A manifest entry, `"writes": true`, shown in the trust question. Without it the call is refused.
- Yokai picks the agent the way it names things: your helper model if set, otherwise your last used agent.
- The run is locked down as a review is, in an empty folder: every approval refused, one at a time. Changed while building, after a security review: the commit message run leaves Codex's MCP servers on and Cursor and Grok Build outside their sandbox.
- `instructions` is at most 80,000 characters, as for reviews. The run ends after 60 seconds.
- `docs/EXTENSIONS.md` and `docs/SECURITY.md` are updated with it.

## Calls I made, please check

- **No question before each draft.** Opening the form sends your branch's diff to your agent's model, as the mock shows. You agree once, when you trust the extension. Reviews still ask every time.
- **Same limits as commit messages.** Cursor and Grok Build keep your own settings, so commands you already allowed there stay allowed.
- **Built in two slices:** comment and approve first, then create with drafting.

## Tests

A fake `glab`, a fake agent and a real git repository with a local remote. Cover: each write and its refusal and timeout, the approval of an outdated commit, a push that is refused, `write` without the manifest entry, a failed draft, and the form in Electron from button to created request.

## Left to the plan

The exact GitLab endpoints and `glab` flags, checked against current documentation before use, and how the mock's footer is drawn with the existing blocks.

## Changes after review

- GitLab runs lines such as `/merge` in a description as commands, so they are removed from a drafted or commit-filled description. What you type yourself is sent as typed.
- Only an HTTP 4xx from GitLab counts as a refusal. Anything else says the write may have gone through.
- A typed comment is kept by the extension until it is posted.
- The push publishes no tags.
