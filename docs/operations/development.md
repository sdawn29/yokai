# Development

## Set up

Use Node.js 24.14.1 or newer and pnpm 12.31.0, in a desktop session.

If pnpm says `Failed to switch pnpm`, the one you have is too old to fetch the pinned version. Install that version itself with `npm install -g pnpm@12.31.0`.

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm build
```

```bash
pnpm start
```

Electron downloads its platform binary on first launch. Fetch it ahead of time with `pnpm --filter @yokai/desktop exec install-electron`.

There is no watch mode for the app: build, then restart it to see a change.

## Package the app

```bash
pnpm package
```

`apps/desktop/scripts/package.mjs` writes `dist/Yokai.app` and a disk image, using `@electron/packager` 20.3.1 and macOS's own `sips`, `iconutil`, `codesign` and `hdiutil`. It runs on a Mac and builds for that Mac's processor. The signature is ad hoc: it lets the app run, and says nothing of who made it.

To make a copy for other people, sign it with the **Developer ID Application** certificate in your Keychain, and have Apple notarize it:

```bash
pnpm package --notarize
```

It sends the app and then the disk image to Apple, waits for both answers and attaches them, so the app opens without a network. Either one also makes the ZIP that [updates](../internals/architecture.md#updating-yokai) are installed from. `--sign` only signs. Notarizing needs an Apple sign-in, saved once in the Keychain under the name `yokai-notary`. The command asks for an API key, or for an Apple ID with an [app-specific password](https://support.apple.com/102654):

```bash
xcrun notarytool store-credentials yokai-notary
```

A signed app runs under the hardened runtime. `scripts/entitlements.plist` lists the two things it is allowed on top: compiling JavaScript, and asking to control other apps, for commands in the terminal that use AppleScript.

[Architecture](../internals/architecture.md#packaged-app) has the layout, and [Testing](testing.md#test-the-packaged-app) how to check it.

`--version 0.1.1` names the version. Without it the app is 0.0.0.

A version tag does all this at GitHub. See [Branches and releases](releasing.md).

## Where things are

| Folder | Holds |
|---|---|
| `apps/desktop` | Electron main process, preload, the Node service, agent adapters and the `yokai` command |
| `apps/web` | The React interface, drawn by the desktop app and served to paired devices |
| `apps/site` | The public [download page](site.md), a static website that the app does not use |
| `packages/workbench-contract` | The types and validation shared by the service and the interface |
| `packages/ui` | Shared components and the theme |
| `docs` | This documentation and the design mocks |

[Architecture](../internals/architecture.md) explains how they fit together. [AGENTS.md](../../AGENTS.md) has the rules for changes.

## Work on the interface

Review the interface in the Electron app, never in a browser on its own: the web package depends on the desktop bridge. Shared components have Storybook:

```bash
pnpm storybook
```

New or changed screens start as a mock under `docs/mocks`. See [Design system](../internals/design.md), the [web package guide](../../apps/web/README.md) and the [UI package guide](../../packages/ui/README.md).

## Without a real agent

Choose **Mock agent** in the **Model** menu. It streams fixed replies, and its **Scenario** menu simulates an approval or a failure, with no account or network.

## Local models

Ollama and LM Studio are off. To work on them, set `offeredNativeAgents` in `packages/workbench-contract/src/agents.ts` to `nativeAgentProvider.options` and rebuild. [Local models](../user/providers-local-models.md) describes how they behave.
