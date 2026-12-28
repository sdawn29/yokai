# Install and start

There is no packaged download yet. Yokai runs from its source folder.

## Requirements

- macOS. It is tested on Apple silicon; Windows and Linux are untested.
- Node.js 24.14.1 or newer and pnpm 12.9.1.
- A logged-in desktop session.

## Install

From the Yokai folder:

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm build
```

```bash
pnpm start
```

Electron downloads its program for your Mac on the first start. To fetch it ahead of time, run `pnpm --filter @yokai/desktop exec install-electron`.

## First launch

Yokai opens on **Home** with an empty draft. Connect an agent next: open **Settings → Providers**, choose one, then **Install** and **Sign in**. See [Providers](providers.md).

To look around without an agent, start a thread and choose **Mock agent** in the **Model** menu. It answers with fixed text, runs nothing and needs no account. Its **Scenario** menu simulates an approval or a failure.

## Update Yokai

Update the source folder, then install, build and start again as above. Quit Yokai first. Threads, projects and settings are kept.

If Yokai also runs [in the background](cli.md), run `pnpm yokai install` again after moving the folder or changing your `PATH`.

Updates to agents are separate: see [Updating an agent](providers.md#update-an-agent).

## Launch variables

These take precedence over saved settings. Settings marks the fields they control.

| Variable | Sets |
|---|---|
| `YOKAI_CLAUDE`, `YOKAI_CODEX`, `YOKAI_GROK`, `YOKAI_CURSOR_AGENT` | The full path of an agent's program |
| `YOKAI_UPDATE_CHECKS=off` | Stops the automatic checks for agent updates |
| `YOKAI_OLLAMA_MODEL`, `YOKAI_OLLAMA_PORT` | Ollama, while [local models](providers-local-models.md) are on |
| `YOKAI_LM_STUDIO_MODEL`, `YOKAI_LM_STUDIO_PORT` | LM Studio, while local models are on |

For example:

```bash
YOKAI_CLAUDE="$(command -v claude)" pnpm start
```
