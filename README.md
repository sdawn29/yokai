# Yokai

A desktop-first, extension-first AI agent harness. Milestone 1 provides a desktop workbench and a local extension runtime. The included Hello Yokai extension adds a command, a view and an echo tool.

## Run locally

Use Node.js 24.14.1 or newer and pnpm 12.9.1.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Electron downloads its platform binary on first launch. You can fetch it ahead of time with `pnpm --filter @yokai/desktop exec install-electron`. The GUI needs a desktop session.

The desktop shell serves the React and Vite bundle. Home is the session workspace with collapsible sidebars and fixture-based Browser and Files previews.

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

The Electron smoke test requires a desktop session. The Storybook interaction and accessibility checks require Google Chrome.

Verified on macOS arm64 with Node.js 24.14.1 and pnpm 12.9.1. Type checking and linting passed, along with 15 core and IPC tests, the Electron smoke test, and the Storybook keyboard and accessibility check. Chrome also verified the Axios-backed browser preview.

See the [architecture](docs/ARCHITECTURE.md), [decision log](docs/DECISIONS.md), and [roadmap](docs/ROADMAP.md) for the current implementation and Milestone 2 scope.
