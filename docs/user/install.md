# Install and start

Yokai is a Mac app. Download it, build it yourself, or start it from its source folder.

## Requirements

- macOS. It is tested on Apple silicon; Windows and Linux are untested.
- To build it or start it from source: Node.js 24.14.1 or newer and pnpm 12.31.0. The app itself needs neither.
- A logged-in desktop session.

## Download the app

Get the disk image from [Releases](https://github.com/sdawn29/yokai/releases) on GitHub, open it and drag Yokai to **Applications**. It is for Macs with Apple silicon, and is signed and notarized.

## Build the app yourself

From the Yokai folder:

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm package
```

This makes `dist/Yokai.app` and a disk image, `dist/Yokai-0.0.0-arm64.dmg`, for the kind of Mac it is built on. Only released copies have a version of their own. Open the disk image and drag Yokai to **Applications**.

The Mac that built it opens it as usual. On another Mac it depends on how the copy was made:

- **Notarized** (`pnpm package --notarize`, which needs an [Apple developer account](../operations/development.md#package-the-app)): macOS asks once whether to open an app from the internet.
- **Built with plain `pnpm package`**: macOS blocks a copy that was downloaded or sent there. Open it once, then choose **System Settings → Privacy & Security → Open Anyway**. Do this only with a copy you built or trust.

The app uses the same threads, projects and settings as Yokai started from source, so only one of the two runs at a time. macOS sees them as different apps. It may ask again before the app reads tokens in the Keychain, or reaches devices on your network. A newly built copy can be asked again too.

## Start from source

```bash
pnpm build
```

```bash
pnpm start
```

Electron downloads its program for your Mac on the first start. To fetch it ahead of time, run `pnpm --filter @yokai/desktop exec install-electron`.

## First launch

While Yokai starts, its window shows the Yokai face and name. This is usually over in a moment. With a slow start, such as when another copy is still closing, **Opening your threads** appears below them.

Yokai opens on **Home** with an empty draft. Connect an agent next: open **Settings → Providers**, choose one, then **Install** and **Sign in**. See [Providers](providers.md).

To look around without an agent, start a thread and choose **Mock agent** in the **Model** menu. It answers with fixed text, runs nothing and needs no account. Its **Scenario** menu simulates an approval or a failure.

## Update Yokai

Yokai can update itself. When a newer version is out, **Update** appears beside its name at the bottom of the left sidebar.

1. Choose it to read what is new, then **Update**. The download goes on if you close the dialog, and **Cancel download** stops it.
2. When it is ready, choose **Restart**. Yokai asks first while a turn runs, unless **Confirm before quitting** is off. If you do not restart, the new version installs when you quit.

Yokai looks for a new version when it starts and once a day. **Settings → Data and support → Version** has **Check for updates**, to look now, and **Check for updates automatically**, to stop looking. Nothing is downloaded until you choose **Update**.

Yokai cannot replace itself in these cases, and offers **Open download page** instead:

- It was opened from its disk image or from **Downloads**. Move it to **Applications** and open it again.
- Your account may not change the app where it is installed.
- The release has nothing for this Mac.

Versions 0.1.0 and 0.1.1 cannot update themselves. Download the newer disk image once and replace the app in **Applications**. A phone or another Mac that is connected cannot start an update.

A copy you built yourself is not updated either. Update the source folder, build the app again and replace the one in **Applications**, or start it from source again. Quit Yokai first. Threads, projects and settings are kept.

If Yokai also runs [in the background](cli.md), run its `install` command again after moving the app or the folder, or changing your `PATH`.

Updates to agents are separate: see [Updating an agent](providers.md#update-an-agent).

## Launch variables

These take precedence over saved settings. Settings marks the fields they control.

| Variable | Sets |
|---|---|
| `YOKAI_CLAUDE`, `YOKAI_CODEX`, `YOKAI_GROK`, `YOKAI_CURSOR_AGENT` | The full path of an agent's program |
| `YOKAI_UPDATE_CHECKS=off` | Stops the automatic checks for updates to Yokai and to agents |
| `YOKAI_OLLAMA_MODEL`, `YOKAI_OLLAMA_PORT` | Ollama, while [local models](providers-local-models.md) are on |
| `YOKAI_LM_STUDIO_MODEL`, `YOKAI_LM_STUDIO_PORT` | LM Studio, while local models are on |

For example:

```bash
YOKAI_CLAUDE="$(command -v claude)" pnpm start
```

An app opened from Finder does not see variables set in a shell. Give them to `open` instead:

```bash
open --env YOKAI_CLAUDE="$(command -v claude)" -a Yokai
```
