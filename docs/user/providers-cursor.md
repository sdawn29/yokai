# Cursor

Yokai uses Cursor's command line agent, not the Cursor editor.

## Set up

Choose **Install** and **Sign in** under **Settings → Providers → Cursor**, or:

```bash
curl https://cursor.com/install -fsS | bash
```

```bash
cursor-agent login
```

The installer also adds an `agent` command, which can replace one of the same name from another tool. Yokai looks for `~/.local/bin/cursor-agent`. Choose another copy in Settings, or start Yokai with `YOKAI_CURSOR_AGENT` set to its path.

## Cursor decides what to ask

By default Cursor reads **and edits** project files without asking at any access level, and runs whatever your Cursor configuration already allows. **Ask** covers only the requests Cursor sends. Yokai does not read or change that configuration.

## How it works with Yokai

- **Plan mode**: plans open above your message. **Start** accepts one and leaves Plan mode; send a message to have it carried out.
- **Q&A mode** is Cursor's read-only mode.
- Subagents show every step and a transcript.
- Pictures it generates show under the reply, and use your Cursor account.

## Limits

- No Auto level, steering or forking.
- **Changed files** covers its edit tools, not changes made by shell commands.
- The model you pick also becomes the Cursor command's own default.
- Cursor may ask its questions in the reply text.
