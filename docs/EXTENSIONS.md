# Extension platform

## Build a local extension

Use the [Hello Yokai manifest](../extensions/example/yokai.json) and [implementation](../extensions/example/src/index.ts) as a starting point. An extension folder contains `yokai.json` and a compiled JavaScript entry. The SDK package is version `0.1.0` and supports contract version `1`. It is available from this repository. Run `pnpm --filter @yokai/sdk build` to build the declarations, then use a local dependency on `packages/sdk` or pack the built SDK for another project. No public package registry is configured.

The manifest must declare `sdkVersion: 1`, a semantic release `version`, a display `name`, an optional one-line `description` (200 characters) and `icon` (`github`, `gitlab`, `jira` or `yokai`), a lowercase `publisher.name` ID, a relative `main` and a `contributes` object containing `commands`, `views` and `tools` arrays. Each contribution ID must be unique and start with the extension ID followed by a dot. `main` identifies a regular `.js`, `.cjs` or `.mjs` file inside the selected folder. Use standard Node module rules for CommonJS or ESM. Install any dependencies yourself before selecting the folder.

| Contribution | Manifest fields in addition to `id` and `title` | Register during activation |
| --- | --- | --- |
| Command | None | `context.commands.register(id, handler)` |
| View | `location` of `sidebar`, `main` or `pane` | `context.views.register(id, handler)` |
| Tool | `description`, `sideEffects`, `inputSchema`, `outputSchema` | `context.tools.register(id, handler)` |

## Runtime contract

Export `activate(context)` and optionally `deactivate()`. The first command, view, or tool invocation activates the extension. Register all declared IDs once in `activate`. Use `context.signal` for the extension lifetime, the handler's `signal` for cancellation of that invocation, `context.log(message)` for workbench logs and `context.subscriptions.push(disposable)` for asynchronous or synchronous cleanup. Shutdown calls `deactivate` and disposes subscriptions in reverse order within the host's cleanup deadline.

Commands return `{ message: string }`. Views return `{ blocks: [...] }`; see [Views](#views).

Tools receive JSON values and return JSON values. The worker compiles both schemas with strict Ajv using draft-07 before module activation and validates both invocation boundaries. The workbench runs tools declared side-effect-free and the credential-backed read tool described below. Other read and write declarations are visible metadata. What a module can reach is set by the [sandbox](#sandbox), not by that metadata. Enabled tools declared side-effect-free with a bounded object input schema are eligible for native models with tool support and external ACP agents with HTTP MCP support. Each agent invocation requires one-time approval of its exact arguments.

## Views

A view describes a screen as data and Yokai draws it with its own components. It cannot choose colors, sizes, icons or class names, and it runs no code in the window.

`location` is `sidebar` or `main` for a page reached from the sidebar, or `pane` for a tab in the right pane's **+** menu.

Register a function that renders, or `{ render, action }` to answer buttons. Both get `signal` and `folder`, the first source folder of the open project or thread, which may be absent.

```ts
context.views.register('publisher.sample.panel', {
  render: ({ folder }) => ({ blocks: [
    { type: 'field', id: 'name', label: 'Name', kind: 'text', value: '' },
    { type: 'actions', actions: [{ id: 'save', label: 'Save' }] },
  ] }),
  action: ({ id, values }) => ({ message: `Saved ${values.name}` }),
});
```

| Block | Fields |
|---|---|
| `text` | `text`, `markdown?`, `strong?`, `copy?`, `label?` (the small heading of a group), `quiet?`, `icon?`, `actions?`, `id?` |
| `heading` | `title`, `description?`, `icon?`, `back?`, `link?`, `refresh?` of `id`, `at?` (milliseconds), `busy?` |
| `facts` | `items` of `text`, `icon?`, `state?`; a wrapping line |
| `status` | `text`, `state`: on, off, running, attention, failed |
| `notice` | `tone`: info, caution, danger; `title`, `text`, `actions?` |
| `loading` | `text`, `bones?`: text, list or comments, for a skeleton |
| `empty` | `title`, `description?`, `actions?` |
| `list` | `id`, `label`, `selectable?`, `searchable?`, `tree?`: open or closed, `rows` of `id`, `title`, `meta?`, `status?`, `actions?`, `selected?`, `group?`, `facts?`, `notes?` |
| `field` | `id`, `label`, `kind`: text, textarea, select, switch, segments, tabs; `value`, `options?` (each may have a short `suffix`), `changes?` |
| `branches` | `source`, `target`; the source can be copied |
| `comment` | `author`, `time` (as shown), `file?`, `text`, `markdown?` |
| `thread` | `comments` of `author`, `time`, `text`, `markdown?`, `sending?`; `file?`, `line?`, `resolved?`, `diff?` or `outdated?` |
| `diff` | `file`, `line?`, `text` (unified diff) |
| `actions` | `actions` of `id`, `label`, `args?`, `style?`, `confirm?` |
| `row`, `column` | `blocks`, `gap?`, `padding?`, `margin?`; see below |
| `columns` | `main` and `side` block lists, no `columns` inside; they stack when narrow |
| `command` | `commandId`, `label`; a command of the same extension |
| `footer` | `text?`, `actions`; only as the last block, held at the bottom of a pane |

`row` and `column` lay blocks out. They draw nothing themselves. `gap` (default 12), `padding` and `margin` (default 0, all four sides) are 0, 4, 8, 12, 16, 24 or 32. They hold any block except `columns`, at most 3 containers deep, and every nested block counts towards the block limit. A row wraps; a row or column inside it takes an equal share, at least 12 rem.

`action({ id, args, values, selected }, context)` returns any of `message`, `dialog` (`{ title, blocks }`), `close`, `open` (another view of the same extension) and `draft` (text added to the open thread's message box, never sent). The view renders again after every action. A list row may carry `open` (pressing it sends that action), `lines` (added and removed counts), `text` (read under it) and `diff` (drawn under that). A `heading` may carry `back` and `link`, `text` may be `strong` or `copy` (a command to copy), and a button with `link` opens that https address in the browser without calling the extension. A `select`, `segments` or `tabs` field with `changes: true` sends an action named after the field. `values` holds the fields of the screen the button is on. List and field ids, and the ids of buttons outside rows, are unique within one view or dialog. A row, a `text` or a button may carry an `icon` (`branch`, `checks`, `user`, `folder`, `refresh`, `edit`, `comment`, `clock` or `diff`); a button with an icon draws as the icon alone, named by its label. `markdown` text is cleaned and drawn like an agent's reply: links open in the browser when pressed, and pictures are shown as their alt text and never fetched. After a press the window shows what it can at once: a row's `open.page` (`title`, `back`, `link?`) draws the page it leads to with a working Back, a tab option's `bones` (`text`, `list` or `comments`) shapes the skeleton under the tabs, a row with `lines` fills in where it is, and Back and a `refresh` icon button keep the list with the button turning.

A row's `notes` are what is said about it, drawn under it: `id`, `title`, `facts?`, `text?`, `diff?` (left out while the row's own diff is open), `selected?` (gives it a tick, sent under the list's id), `actions?`, and `field?` (`id`, `label`, `value`) to edit it in place. Note ids are unique among the list's rows and notes. Rows with a `group` are drawn under that heading. A list with `tree` offers its rows as a file tree, with each row's `meta` as its folder; choosing one opens it. A button with `jump` scrolls to the list, field or `text` with that id, without calling the extension. In a pane, a first `heading` with `back`, `link` or `refresh` is held at the top. Return `busy` in `refresh` while something is still on its way, and refresh the view when it lands.

`context.views.refresh(id)` asks Yokai to render an open view again. Typed text and ticks stay unless the extension sends a different value.

A button with `confirm` asks the person before the extension is called. It does not restrain the extension; see [Security](SECURITY.md).

A property set to `undefined` makes the whole result invalid; leave it out instead. Input a view receives is limited to what fits one message.

Limits: 96 KiB of content, 100 blocks, 200 rows in a list, 100 notes on a row, 12 facts in a line, 50 comments in a thread, 8 actions in a group, 60 KiB of diff, 64 KiB of typed values, four refreshes a second, 30 seconds a call. There is no password field.

## Agent reviews

An extension with `"reviews": true` in its manifest may ask the person's connected agents to review a commit. The trust question says so.

- `context.agents.list()` returns `{ id, label, models?, model? }` for each agent that can review. `models` holds up to 64 of `{ id, label }`, and `model` is the one used when none is named. Both are left out when the agent names no models.
- `context.agents.review({ folder, commit, agent, model?, instructions, changed }, signal)` resolves to `{ findings, readCheckout }`. A finding is `{ level: 'high' | 'medium' | 'low', file, line?, title, comment }`.

A review ends after 10 minutes. `folder` must be a project folder one of the extension's views was given, and `commit` a full commit id the repository already holds. Yokai asks the person before every run, naming the agent and the model, checks out a clean copy, locks the agent down (see [SECURITY.md](SECURITY.md)) and allows one review at a time. A run takes longer than a view action may, so start it without awaiting and call `views.refresh` when it ends. `instructions` is at most 80,000 characters, and the whole request at most 126 KiB.

## Agent text

An extension with `"writes": true` in its manifest may call `context.agents.write({ instructions }, signal)` and get text back. The trust question says so, and Yokai does not ask again for each call.

Yokai uses the person's helper model if one is chosen, otherwise the agent they last used. The agent is held back as for a review, has an empty folder, every approval is refused, and only `instructions` (at most 80,000 characters) reaches it. A call ends after 60 seconds, one runs at a time, and the answer is at most 8,000 characters. It can take longer than a view action may, so start it without awaiting and call `views.refresh` when it ends. See [SECURITY.md](SECURITY.md#agent-text).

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

The service sends a single GET, requires an `application/json` response of at most 16 KiB, and rejects redirects. Use an endpoint that returns data intended for your extension. Callers should validate the response fields before displaying or storing them. [Security](SECURITY.md#extension-credentials)

## Authenticated read tools

To authorize one tool instead of a command, declare its ID in `credential.tool` and set its `sideEffects` to `read`. Use a fixed HTTPS origin and a path template whose placeholders occupy entire segments. Names such as `{owner}` refer to top-level fields in the original tool input. The service allows only bounded unreserved strings or positive safe integers as substitutions. An optional literal query in the manifest stays fixed for every invocation. Keep credentials out of the endpoint and query. Declare a JSON media type in `credential.accept.json` and add `credential.accept.text` if the tool also needs text. See the [GitHub manifest](../extensions/github/yokai.json) and [Jira manifest](../extensions/jira/yokai.json).

The user configures the credential from the extension page and runs the tool from the extension's **Tools** tab. The handler may call `getAuthenticatedJson()` and `getAuthenticatedText()` up to three times in sequence against the resolved endpoint. JSON and text are limited to 96 KiB and 60 KiB respectively. The optional tool `resultText` declaration names a string field and display title for text such as a diff. Other result fields remain visible as JSON. A handler can use `ExtensionError` from the SDK to surface an actionable `INVALID_INPUT`, `INVALID_OUTPUT`, or `BUSY` error.

## Sandbox

On macOS, an extension that names no `programs` can read only its own folder and Node's and Yokai's libraries. It has no network, cannot write and cannot start programs. So:

- Keep every file and dependency it needs inside its folder. A dependency linked from elsewhere is refused.
- Reach a service with a `credential` and `getAuthenticatedJson()`, not `fetch`.
- The `folder` a view is given names the project; reading it is refused.

An extension that names a program runs with the person's full access. [SECURITY.md](SECURITY.md#extension-sandbox) lists what the sandbox does not cover.

## Local trust

A folder added in Extensions is scanned one level deep for `yokai.json`; listing runs nothing. Folder discovery reads only the manifest and checks the entry path. The trust question lists the manifest's `programs`, `reviews`, `writes` and `credential` in words; when a changed extension asks again, what it did not ask for before comes first. The folder is loaded after trust confirmation and lazy activation. Trust covers mutable local code in the selected folder and its dependencies for the life of the application. Disabling removes contributions and enabling recreates state on the next invocation. A crash or timeout removes contributions and leaves an error in the Extensions page. See [Security](SECURITY.md) for the boundary.

Packaged extensions, signatures, auto-updates, development reload and a marketplace remain future work.
