# The same access levels and Plan switch for every agent

Proposed on 2026-12-16, with the mock in [`docs/mocks/unified-access.html`](../../mocks/unified-access.html). The
Plan switch and the four levels are built. The shared plan card is not. Ask, Accept edits and Auto were checked against
the installed CLIs, except a command that writes under Grok Build's Auto; the results are in
[`DECISIONS.md`](../../DECISIONS.md#one-set-of-access-levels-for-every-agent).

## Why

Each agent brings its own permission controls. Claude Code has one **Mode** chip that includes Plan, Codex has a
**Mode** chip with different names plus a separate **Plan** toggle, and Grok Build has a third list. Switching agents
means learning the control again, and the same position in the menu can mean something much more permissive.

## Goals

- Claude Code, Codex and Grok Build offer exactly the same **Access** levels and the same **Plan** toggle.
- A level has one name, icon, color and description. No agent adds or lacks an option.
- Yokai decides what Ask, Accept edits and Full access approve, in one place. **Auto** hands that judgement to the
  agent's own classifier, and asks where there is none.
- The workbench does not branch on the provider's name.

## Non-goals

- A classifier of Yokai's own for **Auto**.
- Codex permission profiles. Only one agent has them.
- "Always allow" or "allow for this session" answers to approvals.
- Access levels for Ollama and LM Studio, which the app lists as local models. Their only tools are Yokai's, which ask
  on every call.
- Generic effort, context length or fast mode. That is a later spec.

## Design

### Levels

| Level | Editing a project file | Running a command, or anything else |
|---|---|---|
| Ask | asks | asks |
| Accept edits | approved | asks |
| Auto | the agent's classifier decides | the agent's classifier decides |
| Full access | approved | approved |

Questions and plans are always shown, and Yokai's extension tools ask at every level.

### Yokai decides

Each agent is told to ask, and Yokai answers for the person when the level allows it. All three adapters already send
approvals through one method in the session manager, so the rule lives there. Adapters say what a request is: a file
edit with its paths, a command, a Yokai tool, a plan or other.

- An edit counts only when every path resolves inside a project folder. Edits to `.git` and to agent settings folders
  such as `.claude`, `.codex` and `.grok` still ask, so an agent cannot widen its own permissions.
- A request that cannot be identified as such an edit is treated as "anything else".
- An approval is one-time, as today. Yokai still never selects an always-allow option.
- A request answered by Yokai is not shown, so the card's size limit does not apply to it. The call still appears in
  the activity timeline.

| Agent | What it is told, at Ask and Accept edits | At Auto | At Full access |
|---|---|---|---|
| Claude Code | `permissionMode: default` | `permissionMode: auto` | as at Ask; Yokai approves |
| Codex | `approvalPolicy: untrusted` | `on-request`, `workspaceWrite`, reviewer `auto_review` | `never` with `dangerFullAccess`, to lift its sandbox |
| Grok Build | mode `default`, `yoloMode` and `autoMode` off | `autoMode` on | as at Ask; Yokai approves |

Claude Code's bypass flag and Grok Build's always-approve switch are not needed, and changing the level needs no
reconnect.

### Auto

Every agent lists **Auto**. A request its classifier still sends to Yokai is shown as a card.

| Agent | Has Auto | Asks instead |
|---|---|---|
| Claude Code | Models that report `supportsAutoMode` | Other models, or when the person's settings disable it |
| Codex | Through `approvalsReviewer: auto_review` | When `allowedApprovalsReviewers` leaves it out |
| Grok Build | Through `autoMode`, offered today | No known case |

- Falling back means behaving exactly as **Ask**. It never falls back to a more permissive level.
- The thread keeps Auto as its choice, so switching to an agent or model that has it turns it on again.
- The fallback is visible: the menu line under Auto says it asks here, and a note stays under the composer while Auto
  is chosen.

### Plan

- **Plan mode** is a switch in the composer's **+** menu, beside **Attach files**, for all three agents. While it is on, a
  **Plan** chip under the box turns it off.
- While planning, Yokai approves nothing by itself, and Codex runs read-only. The level comes back afterwards.
- An agent that enters or leaves planning on its own moves the toggle.
- All three show the same plan card: the plan, **Keep planning** and **Implement plan**, with the level it will run at.

### Where a thread starts

Every thread starts at **Ask**. Yokai names the mode for every session, so a default in the agent's own settings does
not decide.

### Keeping and carrying the level

The level belongs to the thread, so switching agents keeps it. **Ask**, **Accept edits** and **Auto** survive a restart.
**Full access** does not, and a fork starts at **Ask**.

### Full access

Danger color and shield on the chip, and one line under the composer saying the agent edits files and runs commands
without asking. One click, no confirmation dialog.

The risk is accepted: at this level an agent can run any command and change any file the account can reach, including
when a file or page it read tells it to. Because Yokai answers for the person, this covers requests that Claude Code's
own ask rules raise. Its deny rules still block.

## What changes for people

- Codex gains **Auto** and loses its permission profiles.
- Codex threads start by asking, where today they edit project files without asking.
- Claude Code's `defaultMode` setting stops applying to Yokai threads.
- An agent's own allow rules can still let something run without asking, at any level. Yokai cannot see those calls
  before they run.

## Slices

1. The Plan switch for all three agents (built) and one plan card (not built). No new permissions.
2. The four levels for all three agents together, decided in the session manager and saved with the thread (built).
   Where managed settings forbid Auto or Full access, the level asks instead of approving around them.
3. Generic model options, in their own spec.

Each slice is tested with the mock agents: what each level approves, edits outside the project or in protected folders
asking, Auto asking where it is unavailable, Plan approving nothing and Full access not surviving a restart.

Still to check: a command that writes under Grok Build's Auto, and Full access with any of the three CLIs.

## Approaches

| Choice | Considered | Outcome |
|---|---|---|
| Who decides | Yokai answers the agent's requests | Chosen: one rule, identical options |
| Who decides | Map each level to the agent's own modes | Rejected: agents lack some levels and mean different things |
| Auto where unsupported | Listed, and asks | Chosen: the menu is the same everywhere |
| Auto where unsupported | Left out of the menu | Rejected: options would differ between agents |
| Controls | Access and Plan apart | Chosen: they answer different questions, and T3 Code separates them |
| Full access | Saved with the thread | Rejected: a permissive level would outlive the reason for it |

## Left to the builder

Names and shapes of contract fields, the protected path list beyond the folders above and test fixtures.

## Docs to update

`SECURITY.md` (Yokai approving requests, protected paths, Full access, what is saved), `WORKBENCH.md` (the two
controls and the plan card), `AGENTS.md`, `DESIGN.md` (level names) and `README.md` (Grok Build's mode text).
