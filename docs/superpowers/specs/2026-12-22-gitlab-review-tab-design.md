# GitLab Review tab design

## Intent

On an open merge request, a **Review** tab has one of your agents review the change with the whole checkout to read. It lists findings you can edit, choose and send to your thread. The look is the approved mock, `docs/mocks/gitlab-mr-pane.html`.

## Goals

- Findings that use the rest of the code, not only the diff.
- Every provider Yokai connects to can review.
- The reviewed branch cannot configure the agent or run anything by itself, and nothing is written to GitLab.
- Your own working copy, branch and index are untouched.
- The extension host gains generic capabilities only. GitLab stays in the extension.

## Not in scope

Posting comments or approving (the "act" part), running tests or builds, keeping findings after Yokai quits, a list of files as the agent reads them (the mock's progress list; a spinner and **Stop** stand in).

## Approaches

| | Gets | Costs |
| --- | --- | --- |
| Diff only, in an empty folder | Small and safe | Cannot see the rest of the code |
| **Full checkout (chosen)** | Findings in context | A separate checkout and a locked down agent run |
| Open a thread with the request | Almost no work | No findings cards |

Snehasish chose the full checkout.

## The risk

A branch under review is someone else's code. Opened as it is, its agent settings (`.claude`, `.mcp.json`, `.codex`, `.cursor` and the like) could run commands on this computer; a tracked git hook folder could run during checkout; a symbolic link could point the agent at files outside the folder; and text in the code could try to instruct the agent. The review is therefore its own kind of run, not a thread.

## How a review runs

1. **Start review** asks in a native confirmation: the agent, the request, what limits it, and that its code is sent to that agent's model.
2. The extension fetches the request's head with your git sign in (`refs/merge-requests/<iid>/head`). This adds objects to your repository and no branch. GitLab deletes that ref 14 days after a request is closed or merged, so older ones cannot be reviewed.
3. Yokai checks that commit out in a temporary folder with hooks off (`core.hooksPath`), symbolic links off (`core.symlinks=false`) and large file download off.
4. **The copy is cleaned before any agent sees it.** Every agent settings and instruction file and folder, at any depth, is deleted, and so is the link back to your repository (`.git`). The agent reads a plain folder of code. Changes to the deleted files are still in the diff it is given.
5. The agent runs there once, with every approval refused and the strongest reading limit its provider offers.
6. Its answer must be a list of findings (level, file, line, title, comment). Anything else is a failed review.
7. The folder is removed, also on **Stop**, failure, the 10 minute limit and quit.

## Every provider reviews

Step 4 protects all of them from the branch. How much else holds an agent back differs:

| Provider | Limit | Who enforces it |
| --- | --- | --- |
| Claude Code | Read and search tools only, no MCP servers, no hooks | Yokai |
| Codex | Read only sandbox, no network | Codex's sandbox |
| Ollama, LM Studio | Only Yokai's own read, list and search tools, held inside the copy | Yokai |
| Grok Build | Started without folder trust, in its minimal sandbox | The operating system, set up by Grok Build |
| Cursor | Its Q&A mode. It will not open a folder without trusting it | Cursor |

- A local model that cannot use tools gets the diff and the changed files in full, and the result says it did not read the rest.
- Local models get a higher limit on tool calls for a review than the four of a thread turn.
- The exact options are checked against current official documentation before they are used, and each limit gets a test. An option that turns out not to exist is reported to you, not quietly dropped.

What remains, and the confirmation says it for the agent chosen:

- **Grok Build** on macOS limits network use only through proxy settings.
- **Cursor and Grok Build** keep your own settings for them, including commands and MCP servers you have already allowed. Text in a branch could try to get one used, and Yokai cannot stop that. A command that runs can use the network.
- **Codex** can read files outside the copy, so a finding could quote a private file. It has no network.

## What the host gains

- `context.agents.list()`: the connected agents.
- `context.agents.review({ folder, commit, agent, instructions }, signal)`: steps 1 and 3 to 6, returning the agent's text. The window of consent and the limits belong to Yokai, so an extension cannot loosen them. One review at a time.
- A manifest entry, `"reviews": true`, shown in the trust question. Without it the calls are refused.
- An action result may carry `draft`: text added to the thread's message box, never sent.

## What the pane shows

- A fourth tab, **Review**, with the finding count.
- Before a review: an agent choice and **Start review**.
- Running: the agent's name and **Stop**. The rest of the pane stays usable.
- Findings: counts by level, then one row each with a checkbox, level, `file:line`, the comment and the changed lines. **Edit** changes the text. **Send to thread** adds the chosen ones to your message box.
- No findings, stopped and failed each have their own screen.
- New commits since the review show a caution and **Review again**.

## Tests

No real agent or GitLab is used. A fake agent and a real git repository cover: hooks and links stay off, settings files are gone, the working copy is unchanged, the folder is removed on every ending, the limits each adapter is started with, a bad answer, and the pane from **Start review** to **Send to thread**.

## Left to the plan

Exact wording of the agent's instructions, and how rows with an editable comment are drawn with the existing blocks.

## Changes after review

- A finding whose path points outside the repository is kept under the file's name alone, so an answer of only such paths never reads as no findings.
- Files that are not sent to the agent are named to it and counted on the screen.
- Send to thread takes whole findings up to 7,000 characters and says how many did not fit.
- Grok Build uses its `strict` sandbox, not `minimal`: in a live run of 1.0.116 no file tool worked under `minimal`. `strict` also reads system folders, and on macOS `~/Library`.
