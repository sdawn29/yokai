# Decision log

## Confirmed scope

Yokai is a clean-slate, general-purpose desktop harness with a public extension platform. The same SDK must serve first-party and third-party extensions. Milestone 1 delivers Electron and React, typed and validated IPC, a supervised extension process, commands, views, tools, and a working sample. Local Claude Code, Codex CLI and Cursor agent integrations, direct model support, and Jira/GitHub/GitLab workflows remain product requirements for later milestones.

## Milestone 1 decisions

- Separate the independently built web workbench, desktop host, shared workbench contract and UI library. Keep the extension core and host within desktop, and the public SDK independent.
- Use Electron utility processes and a small versioned request/response protocol over Electron's process channel. Extension authors depend on SDK v1. Its public version is independent of the private RPC version.
- Use explicit trust for built local folders and in-memory installation state. The required SDK version is a manifest integer. Namespaced declarations also serve as activation triggers on first access, so separate activation-event strings and capability declarations are deferred.
- Use declarative views with text and extension-owned command buttons. Manifest metadata describes views and tools. SDK registration attaches the implementation during activation. Both sidebar and main contributions open in workspace tabs.
- Build the renderer with Vite and serve only built assets over Electron's custom scheme. This slice has a build-and-run development loop. Packaging and live reload remain open.

- Treat the right sidebar as route-owned UI. Home supplies Browser and Files. Extensions, Tools and contributed views use the full remaining workspace. The browser and file previews use fixtures.

## Dependency API checks

Versions resolved in `pnpm-lock.yaml` are the reproducible baseline. Development was verified with Node.js 24.14.1 and pnpm 12.9.1.

- Electron 45.6.1. Verified the sandboxed preload, context bridge, invoke handlers, frame checks, utility process messaging and exit events, secure standard scheme protocol handling, and native dialogs. The Electron package downloads the matching binary on demand. [Security](https://www.electronjs.org/docs/latest/tutorial/security) · [Context bridge](https://www.electronjs.org/docs/latest/api/context-bridge) · [IPC](https://www.electronjs.org/docs/latest/api/ipc-main) · [Utility process](https://www.electronjs.org/docs/latest/api/utility-process) · [Protocol](https://www.electronjs.org/docs/latest/api/protocol) · [Dialogs](https://www.electronjs.org/docs/latest/api/dialog) · [Installation](https://www.electronjs.org/docs/latest/tutorial/installation)
- React and React DOM 19.3.1, Vite 8.4.1, and TypeScript 5.9.3. Verified React root mounting, Vite static builds and Node runtime requirements, and strict TypeScript compilation. [React](https://react.dev/reference/react-dom/client/createRoot) · [Vite](https://vite.dev/guide/) · [TSConfig](https://www.typescriptlang.org/tsconfig/) · [pnpm workspaces](https://pnpm.io/workspaces)
- Zod 4.6.7, Ajv 8.20.0 and semver 7.8.6. Use strict data schemas and structured parsing errors, compile synchronous draft-07 tool schemas and validate manifest release versions. [Zod](https://zod.dev/api) · [Ajv](https://ajv.js.org/json-schema.html) · [node-semver](https://github.com/npm/node-semver)
- Use ESLint 10.16.0 flat config with typescript-eslint 8.74.0, Node's built-in test runner and child-process APIs for core checks, and Playwright Core 1.65.2 for the Electron smoke test. [ESLint](https://eslint.org/docs/latest/use/configure/configuration-files) · [typescript-eslint](https://typescript-eslint.io/getting-started/) · [Node test runner](https://nodejs.org/api/test.html) · [Node child processes](https://nodejs.org/api/child_process.html) · [Playwright Electron](https://playwright.dev/docs/api/class-electron)
- Use TanStack Router 1.171.0 with hash history, TanStack Query 5.108.4 for revisioned async data and Zustand 5.1.0 for layout state. Axios 1.22.0 reads static browser-preview fixtures. [Router](https://tanstack.com/router/latest/docs/guide/history-types) · [Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-options) · [Zustand](https://zustand.docs.pmnd.rs/reference/apis/create) · [Axios](https://axios.rest/pages/advanced/create-an-instance)
- Use UI SDK React and Core 0.1.0-beta.24, Tailwind CSS 4.3.5 for shared grayscale styling, and Storybook 11.0.2 with its React and Vite framework. UI SDK React components stay in the UI package. The workbench and Storybook each load the UI SDK Core layer declaration before Tailwind and import its defaults into Tailwind's components layer. [UI SDK React](https://ui-sdk.dev/docs/react/installation) · [Tailwind Vite integration](https://tailwindcss.com/docs/installation/using-vite) · [Storybook React and Vite](https://storybook.js.org/docs/get-started/frameworks/react-vite)

- Use the Hugeicons React renderer 1.1.10 and Core Free icons 4.4.0 for workbench glyphs. The UI package imports named glyphs and applies shared presentation defaults. [Hugeicons React setup](https://hugeicons.com/docs/integrations/react/quick-start)

## Milestone 2 mock session decision

The first Milestone 2 slice uses a bounded in-memory session snapshot over the existing Electron IPC bridge. Stop and approval target a specific active turn. Approval applies only to the simulated action. The mock adapter uses abortable Node promise timers. [Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc) · [Node promise timers](https://nodejs.org/api/timers.html#timers-promises-api)

Cursor CLI is the first external provider. Use the official TypeScript SDK `@agentclientprotocol/sdk` 2.12.1 on its stable ACP v1 entry point. The adapter uses the SDK's validated stdio transport, negotiates the version before opening a session, accepts text chunks, and maps approvals to the original ACP option IDs. Cursor CLI `2026.10.01-e373342` verified the live handshake. [ACP TypeScript SDK](https://agentclientprotocol.github.io/typescript-sdk/) · [ACP Prompt Turn](https://agentclientprotocol.com/protocol/v1/prompt-turn) · [Cursor ACP command](https://forum.cursor.com/t/not-found-agent-acp/154508/2)

## Open decisions

SQLite, ACP and MCP, OS-backed credentials, and later daemon extraction still need validation in their respective milestones. OS support beyond the tested macOS arm64 development setup, package distribution, SDK compatibility policy beyond v1, enforceable extension isolation and the connector authentication model remain open. Effect, a custom archive, a marketplace, a workflow DSL, Monaco and terminal integration are deferred.
