# Yokai web workbench

The React interface of the desktop app. Electron draws it, and the service serves it to paired devices. Do not run it on its own; see [Development](../../docs/operations/development.md#work-on-the-interface).

## Structure

`app/` owns routes, the query provider and the workbench frame. `features/` holds one folder for each part of the interface, which exports what others may use through `index.ts`. Feature-specific UI lives in `components/`, query keys, options and mutations in `data/`, and pure logic in `model/`. Add folders when there is code to put in them.

`platform/` implements the typed client. Desktop operations go through the sandboxed preload, and a paired device's through `remote-bridge.ts`. A query's abort signal becomes a cancellation by request ID.

## Routes and state

- `/` is Home. The `session` search parameter selects a thread, and `project` opens a project's overview.
- `/settings` holds every settings page.

Routes share one entry document through hash history. The router owns navigation, TanStack Query owns data from the service, and Zustand owns layout and drafts.

## Configuration

`src/config/constants.ts` defines route paths, shortcuts and workspace defaults. IPC names and error codes live in `@yokai/workbench-contract`, and theme tokens in `@yokai/ui`.
