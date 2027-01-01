# Providers

A provider is an agent Yokai can talk to. Each one is a separate program on your Mac, with its own account.

## Set one up

In **Settings → Providers**, choose an agent to open it:

1. **Install** runs the vendor's official install script, after showing it to you.
2. **Sign in** opens the agent's own sign-in in your browser.

You can also do both yourself in a terminal. If the program lives somewhere unusual, choose it under **Executable**.

| Status | Meaning |
|---|---|
| **Ready** | Can answer in a thread |
| **Sign in needed** | Installed, not signed in |
| **Update available** | Works, with a newer version out |
| **Not installed** | Not found on this Mac |
| **Off** | **Offer in new threads** is off |

Yokai never reads or stores an agent's credentials, and passes on no API-key variables.

## What each supports

| | [Claude Code](providers-claude.md) | [Codex](providers-codex.md) | [Grok Build](providers-grok.md) | [Cursor](providers-cursor.md) |
|---|---|---|---|---|
| Images and text files | Yes | Yes | Yes | Yes |
| Steer a running turn | Yes | Yes | Yes | No |
| Plan mode | Yes | Yes | Yes | Yes |
| Q&A mode | No | No | No | Yes |
| Auto access | On models that allow it | Yes | Yes | No |
| Fork a conversation | Yes | Yes | Yes | No |
| Resume after a restart | Yes | Yes | Yes | Yes |
| Plan limits | Claude plans | ChatGPT plans | No | No |
| What fills the context | By part | Cached, new, written | Total | Total |
| Browser, pages, MCP tools | Yes | Yes | Yes | Yes |

[Ollama and LM Studio](providers-local-models.md) are turned off for now.

## Update an agent

Yokai checks for new versions of the agents at start and once a day, and never updates one by itself. Choose **Update** in Settings to run the agent's own update command. Turn the checks off with **Notify me about updates**.

## Turn one off

Open it and switch off **Offer in new threads**. New messages can no longer use it, in saved threads too. Replies in progress can finish, and saved settings stay.
