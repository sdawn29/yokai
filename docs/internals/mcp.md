# Third-party tools

How Yokai connects MCP servers to agents. For adding, signing in to and using servers, see [MCP servers](../user/mcp-servers.md).

## Configuration rules

- `type` may be `stdio`, `http` or `streamable-http`. `sse` is refused.
- A remote URL uses HTTPS, or HTTP on localhost, 127.0.0.1 and [::1]. It may have a query, but no user name, password, fragment or query field named like a credential, such as `apiKey`.
- A command line is split on spaces and quotation marks, and nothing in it is expanded. A program is looked up on the login shell's PATH, read once when the first local server starts. Its working directory is the home folder.
- `${TOKEN}` and `${env:TOKEN}` name private values in the server's macOS Keychain namespace. Exported shell variables are not used for them. A reference can sit inside a longer value and can have a default, as in `${REGION:-eu}`.
- A variable or header whose name ends in a word such as TOKEN, KEY, SECRET, PASSWORD or AUTHORIZATION must use a reference without a default, optionally after a scheme such as `Bearer`. The form saves such a value as a reference even if the secret itself was pasted. The check goes by name, so it cannot recognize a secret saved under another one.
- OAuth needs a loopback callback, and dynamic registration unless a client is given under `oauth`. Omit `clientSecret` for a public client.
- `pnpm yokai token github:TOKEN` saves a value through the local control socket. The name and variable must identify one server.
- Editing creates a new server identity and clears its credentials and overrides. Removing one leaves the executable and any agent configuration in place.
- Saving a server that an agent proposed requires the desktop host's confirmation.

## Scopes and discovery

A project server with the same name replaces a machine server for that project. A project or thread switch can narrow access and **Reset** restores inheritance. A globally disabled server stays disabled. Disabling a server ends affected connections and prevents pending approvals from dispatching. It cannot undo a completed upstream operation.

**Your agents** checks the local user's Claude and Cursor JSON files and simple Codex and Grok TOML server sections. This is a read-only, on-demand scan. Review the command or URL, add arguments and supply your own credentials. Imports retain variable references and leave out plain values. Copy a configuration from a server row to reuse it elsewhere. Existing agent configuration stays untouched. Agents may independently load their own copy of a server, outside Yokai's approvals and switches. Paired devices see status only and can use the host's managed tools in conversations.

## Runtime

The Node service uses `@modelcontextprotocol/sdk` 1.32.2. See the [SDK client guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/docs/client.md), [MCP transports](https://modelcontextprotocol.io/specification/latest/basic/transports), [authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) and [tools](https://modelcontextprotocol.io/specification/latest/server/tools). The versioned configuration is stored in the service profile as `mcp-servers.json`. Treat the profile as trusted executable configuration and manage entries through the app.

Each provider session gets its own upstream clients. Claude, Codex and HTTP-capable ACP agents use the session's authenticated loopback bridge. Native adapters use the registry directly when enabled. Tool names are namespaced. The service checks arguments, asks for each invocation and resolves the approved tool again before dispatch. Tool descriptions, results and read-only annotations are untrusted. Browser tools and HTML previews retain their own policies.

Local catalogs are cached in memory by configuration and project. A warm single-page catalog lets the next session defer startup until first use. Use `"eager": true` for a program that needs to start immediately. After 15 minutes a session can refresh in the background. After four hours the next session waits for discovery. When a server says its tools changed, open sessions stay connected and read the list again around the next call or turn. Tools that did not change keep working. An agent may need a new session to see new tools. **Test connection** reconnects idle ones.

A session refreshes an expired sign-in by itself. It never registers a client or opens the browser, so when the refresh is refused, someone has to sign in again.

When a server without headers refuses a connection or a call for want of a sign-in, a thread says so in the status line above its message box, with **Sign in**. A paired device is told to sign in on the host Mac. This is known once something has tried the server, such as an agent session or **Test connection**. After a server is added, changed, switched, tested, removed or signed in to, Yokai closes idle agent sessions so that they reconnect with the new tools, and closes a busy one when its turn ends. A thread in Plan or Q&A mode, with background work running or with no saved session keeps its tools until a new agent session.

## MCP Apps

Yokai draws the page a tool brings with its result, following [MCP Apps](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) 2026-01-26. It declares `io.modelcontextprotocol/ui` when it connects. When a tool names a `ui://` resource in `_meta.ui.resourceUri`, the service reads it after a successful call, and the page appears in the reply with the arguments and result of that call. A tool whose `visibility` leaves out `model` is not offered to agents. The agent still reads the text result. A page over 1,000,000 characters, or arguments or a result over 100,000, is left out. A reply holds four pages in all, shared with `show_html`, saved with the thread.

An app is told the theme, its size and its call. It can report its height, ask to open a link, which asks first, and put text in the message box. It cannot yet call its server's tools or read its resources, add to the model's context, open full screen, or use `permissions` such as the camera. Those requests are refused.

In the desktop app each server's apps have an origin of their own, `yokai://<id>.app`, so they can keep their own storage and run workers. A paired device's browser gives an app no origin, so an app that needs storage or module workers, such as a globe, does not fully work there.

Large catalogs use search and invocation tools. Limits include 512 tools and 32 pages per server, 16 KiB per input schema, 32 KiB per result and 64 calls per response, or 6 KiB and 12 calls for a local model. A longer result is cut and says so, since the call already ran. Calls made at once ask one at a time and then run together. The agent reads the server's own error message. When a server does not answer, the agent is told that the call may still have taken effect. Pictures and sound in a result are left out. Only compatible object input schemas can run. Servers requiring interactive elicitation, legacy SSE transport, resources or prompts may need additional support.

## Migration

Third-party extension folders are no longer loaded. Existing files, trust records and old Keychain entries are left alone. No old consent or credential is imported. Configure GitHub and Jira through MCP for chat access. Their old pages and the example extension are retired. **GitLab pane** keeps the bundled GitLab integration and its existing consent, review and publishing workflow. The private SDK and worker exist for that integration and test fixtures only.
