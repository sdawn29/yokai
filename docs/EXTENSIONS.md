# Extension platform

## Build a local extension

Use the [Hello Yokai manifest](../extensions/example/yokai.json) and [implementation](../extensions/example/src/index.ts) as a starting point. An extension folder contains `yokai.json` and a compiled JavaScript entry. The SDK package is version `0.1.0` and supports contract version `1`. It is available from this repository. Run `pnpm --filter @yokai/sdk build` to build the declarations, then use a local dependency on `packages/sdk` or pack the built SDK for another project. No public package registry is configured.

The manifest must declare `sdkVersion: 1`, a semantic release `version`, a display `name`, a lowercase `publisher.name` ID, a relative `main` and a `contributes` object containing `commands`, `views` and `tools` arrays. Each contribution ID must be unique and start with the extension ID followed by a dot. `main` identifies a regular `.js`, `.cjs` or `.mjs` file inside the selected folder. Use standard Node module rules for CommonJS or ESM. Install any dependencies yourself before selecting the folder.

| Contribution | Manifest fields in addition to `id` and `title` | Register during activation |
| --- | --- | --- |
| Command | None | `context.commands.register(id, handler)` |
| View | `location` of `sidebar` or `main` | `context.views.register(id, handler)` |
| Tool | `description`, `sideEffects`, `inputSchema`, `outputSchema` | `context.tools.register(id, handler)` |

## Runtime contract

Export `activate(context)` and optionally `deactivate()`. The first command, view, or tool invocation activates the extension. Register all declared IDs once in `activate`. Use `context.signal` for the extension lifetime, the handler's `signal` for cancellation of that invocation, `context.log(message)` for workbench logs and `context.subscriptions.push(disposable)` for asynchronous or synchronous cleanup. Shutdown calls `deactivate` and disposes subscriptions in reverse order within the host's cleanup deadline.

Commands return `{ message: string }`. Views return `{ blocks: [...] }` with `text` blocks or `command` blocks referring to commands declared by the same extension. Both view locations open as workbench tabs. The location controls grouping in the sidebar. The open view refreshes after a command completes.

Tools receive JSON values and return JSON values. The worker compiles both schemas with strict Ajv using draft-07 before module activation and validates both invocation boundaries. Tool invocations from the workbench are limited to declarations with `sideEffects: "none"`. The `read` and `write` classifications are visible metadata. Trusted modules execute with the user's access regardless of that metadata. Tool visibility and policy for agent sessions are planned separately.

Folder discovery reads only the manifest and checks the entry path. The folder is loaded after native trust confirmation and lazy activation. Trust covers mutable local code in the selected folder and its dependencies for the life of the application. Disabling removes contributions and enabling recreates state on the next invocation. A crash or timeout removes contributions and leaves an error in the Extensions page. See [Security](SECURITY.md) for the boundary.

Packaged extensions, signatures, auto-updates, development reload and a marketplace remain future work.
