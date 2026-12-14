# Claude's questions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Each task is test first.

**Goal:** Show Claude Code's questions and send the answers back.

**Architecture:** `acp-thread` advertises `elicitation.form` for Claude, turns the schema into a small question list
(`agent-questions.ts`), and waits on the session like an approval. The answers go back as form content.

**Tech Stack:** ACP SDK 2.12.1, Zod, Electron IPC, React, `@ui-sdk/react` radio and checkbox.

**Spec:** `docs/superpowers/specs/2026-12-14-claude-questions-design.md`

## Global Constraints

Work on the checked-out branch; do not commit or push. Never revert the existing uncommitted changes. No new
dependencies. Use `@yokai/ui` tokens. Copy: **Claude Code has a question**, **Skip**, **Send answer**, **Send answers**,
**You answered**, "You skipped. Claude carries on without an answer."

## Review Focus

A second card arriving while one is open; a form answered after Stop; a required field left empty; a form that cannot be
shown in full; an answer that must survive a restart.

## Task 1: Forms in the ACP layer

Files: create `apps/desktop/src/agents/agent-questions.ts`; modify `acp-thread.ts`, `adapter.ts`, the contract.
Produces: `AgentQuestion`, `AgentAnswer`; `questionsFromForm(request)`, `formContent(questions, answers)`;
`TurnContext.requestAnswers?(questions, intro?, signal?): Promise<AgentAnswer[] | 'skipped' | 'cancelled'>`.
Tests: answers, skip, unsupported form declined with a notice, deadline paused, not advertised to Cursor.

## Task 2: Session and history

Files: `sessions.ts`, `history.ts`, contract (`turn.questions`, `answerAgentQuestion`), `channels.ts`, `preload.ts`,
`main/index.ts`, web `platform`. Tests: pending, answered, skipped, expired, stale answer rejected, required field
enforced, saved and restored.

## Task 3: Card and record

Files: create `question-card.tsx`; modify `agent-conversation.tsx`, `turn-activity.tsx`, `live-status.tsx`,
`agent-mutations.ts`, docs. Test: a desktop test drives three questions and a skip.

## Task 4: Verify

Screenshot, one real-Claude run from a script, self-review, every check.
