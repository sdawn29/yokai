# Extension platform

The public SDK is a versioned contract, not access to internal core objects. First-party extensions must use the same contribution mechanisms as external developers. Extension ID is publisher.name; namespace contributions by extension ID.

Initial contributions: commands, sidebar/main views, tools. Later: agents, models, connectors, skills, workflows, triggers, settings, themes, context providers, editors, notifications and memory providers.

Example proposed manifest (validate with a schema):
```json
{
  "id": "example.hello",
  "version": "0.1.0",
  "engines": { "yokai": "^0.1.0" },
  "main": "dist/extension.js",
  "activationEvents": ["onCommand:example.hello.greet"],
  "permissions": [],
  "contributes": {
    "commands": [{"id":"example.hello.greet","title":"Hello Yokai"}],
    "views": [{"id":"example.hello.panel","title":"Hello","location":"sidebar"}]
  }
}
```

Proposed SDK shape: activate(context), optional deactivate(), context.commands.register(id, handler), context.tools.register(definition, handler), context.window.registerView(definition), context.subscriptions for disposable resources. All privileged APIs are RPC-backed. Tool definition includes ID, description, JSON Schema, side-effect classification and required capabilities; validate arguments and results at host boundary.

Lifecycle: discover manifest without executing code; validate; check compatibility and permissions; activate lazily; register contributions; invoke; deactivate and dispose. Crash handling must remove stale registrations and leave core responsive. Prevent duplicate IDs and path traversal. Start with explicitly trusted local developer folders. Later add safe archive handling, packaged .ykx extensions, signatures, registry and updates.

Views: use host-rendered declarative components first; isolated sandboxed webviews with narrowly scoped message APIs later. Never import arbitrary extension React components into the privileged app bundle.

Developer experience: sample extension, SDK typings, scaffold template, dev reload, logs, tool inspector and documentation. Marketplace is deferred.
