# Attachments

Approved on 2026-12-14 from the mock in [`docs/mocks/agent-attachments.html`](../../mocks/agent-attachments.html).

## Behaviour

- Threads with Claude Code, Codex and Cursor take images (PNG, JPEG, GIF, WebP) and text files, by the paperclip, paste or
  drop. Local models and the mock agent do not.
- Up to 8 per message, 8 MB together. Text files up to 256 KB. An image over 2.5 MB is redrawn smaller before it is
  sent, because one agent message cannot carry more than 4 MB; a source over 20 MB is refused.
- A message may be attachments alone.
- Images go as ACP image blocks. A text file goes as an embedded resource, or as quoted text to an agent without that
  capability. An agent that does not take images fails the turn and says so.
- The bytes are never kept. A thread records each name, kind and size; the thumbnail lasts until Yokai quits.
- Because the bytes are gone, a message with attachments offers no Retry. A fresh session built from the saved
  transcript is told the names only.

## Security

The renderer reads files the person picked and sends their bytes, never paths. The main process checks types, sizes and
counts. Thumbnails need `img-src data:`.

## Approaches

| Considered | Outcome |
|---|---|
| Renderer sends bytes over IPC | Chosen: no new file access for the main process |
| Main process opens a file dialog and reads paths | Rejected: paste and drop have no path |
