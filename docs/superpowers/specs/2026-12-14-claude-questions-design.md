# Claude's questions

Approved on 2026-12-14 from the mock in [`docs/mocks/agent-questions.html`](../../mocks/agent-questions.html).

## Why

Claude Code can ask multiple-choice questions while it works. The adapter only allows that for a client that says it can
show forms, which Yokai does not.

## Behaviour

- Yokai tells the Claude adapter it can show forms. Codex and Cursor are unchanged. URL forms are not offered.
- A question card sits where the approval card does, one question at a time, with Back, Next and **Send answer(s)**.
  Single choice uses radios, several choices use checkboxes, and "Other" is a text field.
- **Skip** (Esc) declines the form, and Claude carries on. Stop cancels the turn and the question.
- Waiting does not count against the prompt deadline, and expires after 10 minutes.
- The reply keeps the questions and answers, and they are saved with the thread.
- Forms from MCP servers use the same card. The request does not name the server, so the card says
  **Claude Code has a question** and shows the form's message. A form with number or boolean fields, or one too large to
  show in full, is declined with a notice.

## Non-goals

Option previews, URL forms, forms for other agents, and saving a half-filled card across restarts.

## Approaches

| Considered | Outcome |
|---|---|
| One question at a time | Chosen: fits a short window |
| All questions stacked in one scrolling card | Rejected: cramped |
