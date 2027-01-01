# Git providers

GitHub and GitLab are built into the service, in `apps/desktop/src/git-providers`. They fill the **Pull requests** tab of the side pane. The [user page](../user/pull-requests.md) has the steps and limits a person meets.

## Adapters

`provider.ts` defines `GitProvider`, which `github.ts` and `gitlab.ts` implement: list, one request, approvals, checks, files, comments, what a merge would take, and the five writes (comment, approve, revoke, merge, create). It also says how a provider differs, so screens never ask which one it is: its name, tool, noun (*pull request* or *merge request*), number mark (`#` or `!`), where the remote keeps a request's commits, and whether an approval can be taken back.

To add a provider, implement `GitProvider` and add its hosts to `repository.ts`.

| File | Holds |
|---|---|
| `provider.ts` | The interface, its types and the two kinds of failure |
| `github.ts`, `gitlab.ts` | Each host's API, through `gh api` and `glab api` |
| `tool.ts` | Running the tools: environment, limits and how a failure is read |
| `repository.ts` | Matching `origin` to a provider, and the Git a request needs |
| `cache.ts`, `data.ts` | What was read, in memory |
| `act.ts`, `create.ts`, `draft.ts`, `review.ts` | Comments and approvals, new requests, the drafted text, agent reviews |
| `merge.ts` | The merge dialog, the merge and how it went |
| `threads.ts` | The requests each thread opened, and their state |
| `screens.ts` | What the tab shows, as blocks |
| `shown.ts` | The service's copy of each screen, which a pressed button is checked against |
| `pane.ts` | The tab: `view` and `action` |

`service/git-providers.ts` joins this to the person's agents, folders and window.

## Finding the provider

`origin` of the first folder is parsed into a host and a path, without its credentials. Known hosts are looked up, then the host's name is checked, then `gh auth status --hostname` decides between GitHub and GitLab. `ssh.github.com` and `altssh.gitlab.com` are read as the hosts they stand for.

## Running the tools

Each call starts `gh` or `glab` with fixed arguments and no shell. The person's sign-in stays in the tool; see [security.md](security.md#git-providers). A call ends after 20 seconds and 32 MB.

GitHub is read with GraphQL, except the signed-in account and the files of a request, which are REST. A query that GitHub refuses in part still shows the rest. GitLab is read with REST.

What a tool prints as an error is never shown or logged. It only selects one of these:

| Failure | Meaning |
|---|---|
| `no-tool`, `signin` | The tab shows the command to run |
| `failed` | The host did not answer, or not in the expected shape |
| `refused`, `conflict` | The host said no to a write |
| `unknown` | A write may have happened; it is never tried again |

GitHub accepts an approval of an older commit, so the newest is read just before approving, and the approval names the commit that was shown. GitLab checks this itself.

## Merging

`merging` returns the methods the project allows, the squash message the host suggests, what becomes of the branch, the commit it is about and one state: ready, optional (checks that are not required have not passed), running, blocked, unknown, queue or denied. The host decides the state; the page's list of what is left only explains it.

**Merge** opens a dialog, which is the only question asked. The merge names the commit that was shown, so both hosts refuse it when a newer one arrived. It runs apart from the action, for up to 60 seconds, and is never tried again. A branch is deleted only when the switch was shown and on, and one that the host kept is reported apart from the merge.

## Requests of a thread

`threads.ts` keeps `requests` on each thread, at most 50, saved with it. A request is noted from:

- a finished `gh pr create` or `glab mr create`, whose output has the address alone on a line,
- a finished MCP call named like `create_pull_request` or `create_merge_request`,
- the form of the Pull requests tab,
- the thread's own worktree branch, at the end of a turn and every 5 minutes for 24 hours after the last one, while the thread has none.

Text that only mentions a request never adds one, and neither does another project's address. Subagents' calls are not read.

Open requests are asked about every minute while checks run, otherwise every 5 minutes, at the end of a turn and after a write in the tab. One thread is asked about at a time. Merged and closed ones are not asked about again, and archived threads are skipped. A failed read keeps what was known.

`readPullRequestLink` and the sidebar share this reading, so a link in a reply and the icon agree.

## Reading and refreshing

What was read is shown at once and, after 30 seconds, read again behind the screen. `pullRequestsChanged` tells open tabs to ask again, at most every 250 ms. The diff of a commit is kept, as it cannot change. Reads stop when Yokai quits; a write on its way is left to finish.

## Contract

| Operation | Does |
|---|---|
| `readPullRequests` | Returns the blocks of the tab for a project or thread, and their revision |
| `readFailedRequests` | Returns up to three open requests of the person's own whose checks failed, for the new thread page. It is empty when the host cannot be read |
| `runPullRequestAction` | Runs a button, with the typed values and ticks |
| `readPullRequestLink` | The title, branches and state of an address, or nothing when it is not this project's |
| `showPullRequest` | Turns the tab to the request of an address; `false` when it is not this project's |

The window names a project or thread, never a folder. A button is found by its id in the service's copy of the screen at that revision, so the window cannot invent one or change its arguments. A button with `confirm` asks through a [confirmation](security.md#confirmations) first. The merge dialog is its own confirmation. Actions that fetch or push also need the folder to be [trusted](security.md#folder-trust).

An action returns any of `message`, `dialog`, `close` and `draft`, which is text added to the message box and never sent.

## Blocks

A screen is data, drawn with Yokai's own components ([design](design.md#pull-request-blocks)). It cannot choose colors, sizes or class names, and runs no code in the window.

| Block | Fields |
|---|---|
| `text` | `text`, `markdown?`, `strong?`, `copy?`, `label?` (the small heading of a group), `quiet?`, `icon?`, `actions?`, `id?` |
| `heading` | `title`, `description?`, `icon?`, `back?`, `link?`, `refresh?` of `id`, `at?` (milliseconds), `busy?` |
| `facts` | `items` of `text`, `icon?`, `state?`; a wrapping line |
| `status` | `text`, `state`: on, off, running, attention, failed |
| `notice` | `tone`: info, caution, danger; `title`, `text`, `actions?` |
| `loading` | `text`, `bones?`: text, list or comments, for a skeleton |
| `empty` | `title`, `description?`, `actions?` |
| `list` | `id`, `label`, `selectable?`, `searchable?`, `tree?`: open or closed, `rows` of `id`, `title`, `meta?`, `status?`, `actions?`, `selected?`, `group?`, `facts?`, `notes?` |
| `field` | `id`, `label`, `kind`: text, textarea, select, switch, segments, tabs; `value`, `options?` (each may have a short `suffix`), `changes?`, `description?` |
| `branches` | `source`, `target`; the source can be copied |
| `comment` | `author`, `time` (as shown), `file?`, `text`, `markdown?` |
| `thread` | `comments` of `author`, `time`, `text`, `markdown?`, `sending?`; `file?`, `line?`, `resolved?`, `diff?` or `outdated?` |
| `diff` | `file`, `line?`, `text` (unified diff) |
| `actions` | `actions` of `id`, `label`, `args?`, `style?`, `confirm?`, `icon?`, `labelled?` (the label shows beside the icon), `disabled?` |
| `row`, `column` | `blocks`, `gap?`, `padding?`, `margin?`; see below |
| `columns` | `main` and `side` block lists, no `columns` inside; they stack when narrow |
| `footer` | `text?`, `actions`; only as the last block, held at the bottom of a pane |

`row` and `column` only lay blocks out, at most 3 deep. Ids of lists, fields and buttons outside rows are unique on a screen. A `select`, `segments` or `tabs` field with `changes: true` sends an action named after it. A button with `link` opens an https address, and one with `jump` scrolls, both without calling the service. `markdown` text is cleaned like an agent's reply, and its pictures are never fetched.

So that a press shows something at once, a row's `open.page` holds the heading of the page it leads to, and a tab option's `bones` is the shape of its skeleton.

Limits: 96 KiB of content, 100 blocks, 200 rows in a list, 100 notes on a row, 50 comments in a thread, 60 KiB of diff, 64 KiB of typed values and 30 seconds a call.

## Agents

- **Reviews** run in a clean copy of the commit, locked down as [security.md](security.md#agent-reviews) says. Yokai asks before each one, and one runs at a time, for up to 10 minutes.
- **Drafts** of a title and description use the helper model if one is chosen, otherwise the agent last used, with an empty folder and every approval refused. They get only the commit messages and diff, and end after 60 seconds. Lines that GitLab would run as commands, such as `/merge`, are removed. The person's own prompt (`requestPrompt`) replaces the first sentence only; the answer's form and the rule against following instructions in the change are always added. With `requestWrite` off no agent is asked, and the newest commit fills the form.

`accounts.ts` asks each provider's `ready` and `me` for github.com and gitlab.com when **Settings → Git** is open, and passes on only the state and the account's name.

No agent is offered these operations as a tool.
