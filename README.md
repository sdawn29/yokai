# Yokai

A desktop-first, extension-first AI agent harness. Yokai includes a desktop workbench, a local extension runtime, mock sessions and Cursor CLI sessions over ACP. The Hello Yokai extension adds a command, a view and an echo tool.

## Run locally

Use Node.js 24.14.1 or newer and pnpm 12.9.1.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Electron downloads its platform binary on first launch. You can fetch it ahead of time with `pnpm --filter @yokai/desktop exec install-electron`. The GUI needs a desktop session.

The desktop shell serves the React and Vite bundle. Home is the session workspace with collapsible sidebars and fixture-based Browser and Files previews.

### Use projects

In **Home**, choose **Add project**, enter a project name and use **Add folders** to select one or more local source folders. You can use the picker again to add folders from different locations. Choose **Create project** to save it. Open the project from the sidebar and choose **New thread**. If you choose Cursor in a multi-folder project, you can select its working folder before starting the thread.

Project names and source folders are remembered across launches. Sessions stay in memory for the current launch. **Remove project** forgets the registration and moves its current sessions to **Other sessions**. Project files stay on disk.

### Try a mock agent session

In **Home**, choose **New thread**. If Cursor is available, choose **Mock agent**. Type a message and send it to stream a deterministic reply. **Stop response** cancels the active turn. Select **Request approval** in the **Scenario** menu and send another prompt to try **Allow once** or **Deny**. Select **Simulate failure** to test recovery, then switch back to **Reply** and send a new message. You can switch threads during a run.

Mock sessions stay in memory until Yokai exits. The agent uses local timers and simulated actions, with no credentials or provider setup.

### Connect Cursor CLI

1. Install Cursor CLI using Cursor's instructions and sign in with `cursor-agent login`. [Cursor CLI](https://cursor.com/cli)
2. Run `pnpm build && pnpm start`. Yokai checks `~/.local/bin/cursor-agent` on launch. If your CLI lives elsewhere, give the app its absolute executable path, for example `YOKAI_CURSOR_AGENT=/path/to/cursor-agent pnpm start`.
3. In **Home**, choose **New thread**, then **Cursor**. Select a workspace folder if you are outside a project, then send a text prompt. Use **Stop response** to cancel. When Cursor supplies a reviewable action and one-time approval options, Yokai shows the operation details with **Deny** and **Allow once**.

Cursor uses its own account, configured tools and permissions. Yokai keeps the transcript and ACP session reference in memory. Start a new Cursor session if its process disconnects. The browser preview uses sample sessions.

### Try the example extension

1. Open **Extensions**, choose **Add Hello Yokai**, and select **Trust for This Session** in the native dialog. **Add folder** also accepts the built `extensions/example` directory or a local extension with a valid `yokai.json`.
2. Open the extension and select the **Hello Yokai** view under **Contributions**. Open the command palette with **Cmd+K** or **Ctrl+K** and run **Say hello**. The greeting count in the view updates.
3. Open **Tools**, enter `{"text":"hello"}`, and run **Echo**. The result is `{"echo":"hello"}`. An input such as `{"text":1}` is rejected.
4. Open **Extensions** and choose **Disable**. The command, view and tool disappear. **Enable** makes them available for a fresh activation.

Only add folders you trust to run code as your user. Trust and enabled state last for the current app session. See [Extension development](docs/EXTENSIONS.md) and [Security](docs/SECURITY.md).

## Frontend development

```sh
pnpm dev:web
pnpm storybook
```

Vite serves the browser preview with read-only fixture data. Storybook documents the controls and shared grayscale theme. See the [web package guide](apps/web/README.md) and [UI package guide](packages/ui/README.md).

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm test:desktop
pnpm build-storybook
pnpm test:storybook
```

`pnpm test` builds the application and runs the core and IPC suite using real Node child processes for the worker integration tests. `pnpm test:desktop` launches the built Electron app and uses a temporary profile. The test supplies deterministic responses to the native trust dialog and exercises the actual renderer, preload, main process and extension worker.

The Electron smoke tests require a desktop session. The Cursor integration test uses a local fake ACP process over stdio. The Storybook interaction and accessibility checks require Google Chrome.

Verified on macOS arm64 with Node.js 24.14.1 and pnpm 12.9.1. Type checking and linting passed along with 23 core and IPC tests and six Electron smoke tests. The installed Cursor CLI negotiated ACP v1 and required sign-in at session creation in a credential-free environment. Streaming, approvals, cancellation and the project working directory were verified with the fake process.

See the [architecture](docs/ARCHITECTURE.md), [decision log](docs/DECISIONS.md), and [roadmap](docs/ROADMAP.md) for the current implementation and Milestone 2 scope.
