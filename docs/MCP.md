# Third-party tools

Open **Settings → Tools** on the Mac running Yokai. Use **This Mac** for a shared server, or select a project before adding one. In a conversation, type `/tools` to open the controls for that thread.

## Connect a server

Choose **Add server**. Enter a **URL** or a **Command**, with any headers or environment variables. The name is suggested from it. **JSON** takes pasted configuration for one server, with or without the `mcpServers` object, and **Your agents** lists what your agents already use. Both fill in the form, so you can check it first. A variable or header whose name looks like a credential is saved as a reference, such as `${DATABASE_PASSWORD}`, even if the pasted value was the secret itself. A command line is split on spaces and quotation marks, and nothing in it is expanded. Use only a program or service you trust. Review the destination, executable, arguments and variable names before you agree. Saving enables the server. Testing a command launches it.

A local example for an already installed program follows, as pasted under **JSON**. Replace the path with the actual executable. Yokai looks for it on your login shell's PATH, read once when the first local server starts, so Homebrew, npm and version manager programs are found. Use an absolute path if it is still missing, and restart Yokai after changing your PATH.

```json
{
  "command": "/opt/tools/issue-server",
  "args": ["--stdio"],
  "env": { "ISSUE_TOKEN": "${TOKEN}" }
}
```

A remote server can use Streamable HTTP over HTTPS. For a development server, HTTP is also allowed on localhost, 127.0.0.1 and [::1]. A URL may have a query, but not a user name, a password, a fragment or a query field named like a credential, such as `apiKey`. A `type` of `stdio`, `http` or `streamable-http` is accepted. `sse` is not.

```json
{
  "mcpServers": {
    "github": {
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer ${TOKEN}" }
    }
  }
}
```

- For a static credential, use **Set TOKEN** after saving. References such as `${TOKEN}` and `${env:TOKEN}` identify private values in the server's macOS Keychain namespace. Variables exported by your shell profile are not used for these references. Only its PATH is. A reference can sit inside a longer value and can have a default, as in `${REGION:-eu}`. Other environment and header values can be plain, such as `"LOG_LEVEL": "info"`. A name ending in a word such as TOKEN, KEY, SECRET, PASSWORD or AUTHORIZATION must use a reference without a default, optionally after a scheme such as `Bearer`. This check goes by name, so it cannot recognize a secret saved under another one. The working directory of a local program is the home folder. Never put secrets in a URL, executable, arguments or conversation. These fields can be saved in plain text.
- For OAuth, supply a URL without headers and choose **Sign in**. Complete sign-in in the browser and return to Yokai. The provider must support a loopback callback. For a pre-registered client, include `"oauth": {"clientId":"your-id","issuer":"https://auth.example.org","clientSecret":"${CLIENT_SECRET}"}` beside the URL. Omit clientSecret for a public client. Otherwise the provider must support dynamic registration. **Sign out** clears local credentials. To revoke the remote grant, use the provider's account controls.
- On a headless Mac with a configured server, use `pnpm yokai token github:TOKEN` to provision the value through the local control socket. The name and variable must identify one server. The desktop app and headless service share a profile.
- Choose **Test connection** in a server's menu to refresh the catalog. Expand the count to see tool names. Open threads reconnect to read a server you add, edit, sign in to or enable. An agent can also propose a server for review. Saving a proposal requires the desktop host's confirmation.
- **Edit** opens the same form, with **JSON** for settings it has no field for, such as an OAuth client. Editing creates a new server identity and clears the previous credentials and overrides. Removing a server leaves the underlying executable and any provider configuration in place.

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
