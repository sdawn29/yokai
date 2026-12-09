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

Tools receive JSON values and return JSON values. The worker compiles both schemas with strict Ajv using draft-07 before module activation and validates both invocation boundaries. The workbench runs tools declared side-effect-free and the credential-backed read tool described below. Other read and write declarations are visible metadata. Trusted modules execute with the user's access regardless of that metadata. Enabled tools declared side-effect-free with a bounded object input schema are eligible for native models with tool support and external ACP agents with HTTP MCP support. Each agent invocation requires one-time approval of its exact arguments.

## Authenticated reads on macOS

Declare one HTTPS endpoint and the command that may use it in the optional root-level `credential` field. The endpoint appears in the workbench, so keep credentials out of its path.

```json
{
  "credential": {
    "command": "publisher.sample.identity",
    "endpoint": "https://service.example/identity"
  }
}
```

Declare that command alongside your other contributions. From its handler, call `getAuthenticatedJson()` once to receive the parsed response.

```ts
context.commands.register('publisher.sample.identity', async ({ getAuthenticatedJson }) => {
  const identity = await getAuthenticatedJson();
  if (!identity || typeof identity !== 'object' || Array.isArray(identity) || typeof identity.name !== 'string') {
    throw new Error('Unexpected identity response');
  }
  return { message: `Connected as ${identity.name}` };
});
```

After trusting the folder, open its extension page and choose **Set token**. The native dialog shows the exact approved endpoint. Enter a read-only bearer token issued for that service. The command is available from the command palette. Use **Remove token** on the extension page to revoke local access. Credential entries are bound to the Electron profile, canonical folder, extension ID, command ID, and endpoint. Trust the same folder after restarting to reuse its token. If you move the folder or change its command or endpoint, remove the old token before the change or use Keychain Access to remove the old entry.

Electron main sends a single GET, requires an `application/json` response of at most 16 KiB, and rejects redirects. Use an endpoint that returns data intended for your extension. Callers should validate the response fields before displaying or storing them. [Security](SECURITY.md#extension-credentials)

## Authenticated read tools

To authorize one tool instead of a command, declare its ID in `credential.tool` and set its `sideEffects` to `read`. Use a fixed HTTPS origin and a path template whose placeholders occupy entire segments. Names such as `{owner}` refer to top-level fields in the original tool input. Electron main allows only bounded unreserved strings or positive safe integers as substitutions. An optional literal query in the manifest stays fixed for every invocation. Keep credentials out of the endpoint and query. Declare a JSON media type in `credential.accept.json` and add `credential.accept.text` if the tool also needs text. See the [GitHub manifest](../extensions/github/yokai.json) and [Jira manifest](../extensions/jira/yokai.json).

The user configures the credential from the extension page and runs the tool from **Tools**. The handler may call `getAuthenticatedJson()` and `getAuthenticatedText()` up to three times in sequence against the resolved endpoint. JSON and text are limited to 96 KiB and 60 KiB respectively. The optional tool `resultText` declaration names a string field and display title for text such as a diff. Other result fields remain visible as JSON. A handler can use `ExtensionError` from the SDK to surface an actionable `INVALID_INPUT`, `INVALID_OUTPUT`, or `BUSY` error.

## Local trust

Folder discovery reads only the manifest and checks the entry path. The folder is loaded after native trust confirmation and lazy activation. Trust covers mutable local code in the selected folder and its dependencies for the life of the application. Disabling removes contributions and enabling recreates state on the next invocation. A crash or timeout removes contributions and leaves an error in the Extensions page. See [Security](SECURITY.md) for the boundary.

Packaged extensions, signatures, auto-updates, development reload and a marketplace remain future work.
