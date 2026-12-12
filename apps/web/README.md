# Yokai web workbench

Run `pnpm dev:web` from the workspace root for the Vite browser preview. It reads bundled fixtures through Axios and labels the running mode. Native extension management, command invocation and tool execution are available through the Electron build.

## Feature structure

`app/` owns route assembly, the query provider and the shared workbench frame. `features/` contains Sessions, Extensions, Tools, Extension Views, Command Palette and the shared Workbench snapshot. Each feature exposes its route-facing components and shared functions through `index.ts`. Feature-specific UI lives in `components/`. Query keys, query options and mutations live in `data/`. Pure feature logic goes in `model/` when needed. Add folders when there is code to put in them.

`platform/` implements the typed client. React features use named client operations through query definitions or mutations. Desktop operations go through the sandboxed preload. The browser client uses a private Axios instance, decodes fixture responses with the workbench schemas, and forwards query abort signals. Electron requests that can run extension code translate aborts into request-ID cancellation.

## Routes and state

- `/` is Home. The typed `session` search parameter selects a thread, and `project` opens a registered local folder's overview. Home supplies the Files pane. The Browser fixture and sample files appear only in the web preview.
- `/extensions` and `/extensions/$extensionId` show installed extensions and their details.
- `/tools` and `/tools/$toolId` show registered tools and the selected runner.
- `/settings` holds layout preferences and, in the desktop app, provider setup, installs and connections.

The workbench frame owns the permanent activity rail. Each section supplies the contents of the collapsible sidebar beside it.
- `/views/$viewId` opens a declarative contribution.

All routes share Electron's static entry document through hash history. Query-key factories own the workbench snapshot, agent snapshot and extension view keys. The workbench root subscribes to validated agent updates so they remain current while users navigate. Router state owns current navigation. Zustand owns layout, drafts and sample messages. The pane layout clamps widths against the available viewport and the minimum workspace width without overwriting those preferences.

## Configuration

`src/config/constants.ts` defines route paths, shortcuts, workspace defaults and HTTP limits. `src/config/env.ts` validates Vite's public base URL and is the only feature-app entry point for build-time environment. The web app currently uses no custom environment variables. Shared IPC names and error codes live in `@yokai/workbench-contract`, and theme tokens live in `@yokai/ui`.
