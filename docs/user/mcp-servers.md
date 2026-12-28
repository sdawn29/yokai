# MCP servers

MCP servers give agents extra tools, such as GitHub, Jira or a database. Add a server once in Yokai and every agent can use it. Manage them in **Settings → Tools**, or type `/tools` for the open thread.

## Add a server

Choose **Add server**, then one of:

- the form: a **URL** or a **Command**, with headers or environment variables
- **JSON**: paste a configuration for one server, with or without `mcpServers` around it
- **Your agents**: copy one that Claude, Cursor, Codex or Grok already uses. Their own files are not changed

A local program:

```json
{
  "command": "/opt/tools/issue-server",
  "args": ["--stdio"],
  "env": { "ISSUE_TOKEN": "${TOKEN}" }
}
```

A remote server:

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

Yokai asks you to trust the server before saving. A local server is a program that runs with your account, so add only ones you trust.

Remote servers need HTTPS, or HTTP on this Mac. The older `sse` transport is not supported. A program is looked up on your login shell's `PATH`; use its full path if it is not found, and restart Yokai after changing `PATH`.

## Give it a secret

Write a reference such as `${TOKEN}` in a header or variable, save, then choose **Set TOKEN** and enter the value. It is kept in macOS Keychain.

- A name ending in a word such as TOKEN, KEY, SECRET or PASSWORD must use a reference.
- Variables from your shell are not used for references.
- Never put a secret in a URL, a command, its arguments or a message. Those are saved as plain text.
- `${REGION:-eu}` gives a default to a value that is not a secret.

## Sign in

For a server that uses OAuth, give its URL without headers and choose **Sign in**. Finish in the browser. If a server needs a client you registered yourself, add it under **JSON**:

```json
{
  "url": "https://mcp.example.org",
  "oauth": { "clientId": "your-id", "issuer": "https://auth.example.org", "clientSecret": "${CLIENT_SECRET}" }
}
```

**Sign out** clears what is saved on your Mac. Revoke the grant itself in the service's account settings. When a sign-in expires, the thread says so, with a **Sign in** button.

## Choose where it applies

A server belongs to **This Mac** or to one project. A project's server replaces one of the same name for that project. Switches for a project or a thread narrow access further, and **Reset** follows the wider setting again. A server turned off for the Mac is off everywhere.

**Offer MCP tools to agents** turns all of them on or off.

## Use the tools

Agents find the tools by themselves. **Every call asks you first**, at every [access level](access-levels.md), and shows the exact arguments.

After you add or change a server, idle threads reconnect to see it. A thread in Plan or Q&A mode, or with background work, may need a new thread.

An agent can also propose a server. Nothing is saved until you agree.

Agents may load their own copy of a server from their own configuration. Those calls are outside Yokai's questions and switches.

## MCP Apps

A tool can bring a page with its result, which Yokai draws in the reply. It may load from the domains its server declares. It cannot yet call tools, open full screen or use the camera. On a phone, an app that needs storage may not fully work.

## Edit, test and remove

- **Test connection** reads the tools again. For a local server, this starts the program.
- **Edit** saves it as a new server and clears its secrets, so enter them again.
- **Remove** deletes the configuration and its secrets from this Mac.

## Limits

512 tools for each server, 32 KB for each result (longer ones are cut and say so) and 64 calls in one reply. Pictures and sound in results, and servers that depend on resources, prompts or asking you questions, may not work fully.

How it works inside: [Third-party tools](../internals/mcp.md).
