/** Trusted extensions and their saved tokens. */
import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { app, dialog, utilityProcess } from 'electron';
import type { BrowserWindow } from 'electron';
import { discover, scanFolder } from '../extension/discovery';
import type { Candidate } from '../extension/discovery';
import type { Trusted } from '../extension/trust-store';
import { FolderStore } from '../extension/folder-store';
import { TrustStore } from '../extension/trust-store';
import { declaredBy, extensionQuestion } from '../extension/trust-question';
import { programEnvironment } from '../extension/program-environment';
import { CredentialBroker } from '../extension/credential-broker';
import { macKeychain } from '../extension/keychain';
import { promptForCredential } from './credential-prompt';
import { countContributions, ExtensionManager } from '../extension/manager';
import { createReviews } from '../agents/review-run';
import { withReviewCheckout } from '../projects/review-checkout';
import { agents } from './agents';
import { YokaiError } from '@yokai/workbench-contract';
import type { Actions, ViewActionRequest, WorkspaceScope } from '@yokai/workbench-contract';
import { confirmOver } from './confirmation-view';
import { desktopLimits, isWorkbenchDocument, setupConfig } from '../config/constants';
import { viewChanged, workbenchChanged } from '@yokai/workbench-contract/channels';
import { dialogs, ensureSettingsWritable, quitting, window } from './runtime';
import { workspaceRoots } from './workspaces';
import { reviewModels } from './model-catalogs';

let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

const profileKey = createHash('sha256').update(app.getPath('userData')).digest('hex');
export const trust = new TrustStore(path.join(app.getPath('userData'), 'trusted-extensions.json'));
const folders = new FolderStore(path.join(app.getPath('userData'), 'extension-folders.json'));
const credentials = new CredentialBroker(macKeychain(profileKey));
export const credentialPrompts = new AbortController();
export let credentialWrite: Promise<void> | undefined;
export const reviews = createReviews({
  agents: () => agents.reviewers(),
  models: (id) => reviewModels(id),
  external: (id) => agents.externalFactory(id),
  native: (id) => agents.nativeModel(id),
  confirm: (question) => asking((owner) => confirmOver(owner, question)),
  checkout: withReviewCheckout,
  write: (instructions, signal) => agents.writeText(instructions, signal),
});
export const manager = new ExtensionManager(
  async ({ root, manifest }) => {
    const env = await programEnvironment(manifest.programs, process.env,
      setupConfig.fallbackDirectories, setupConfig.systemDirectories);
    const child = utilityProcess.fork(path.join(__dirname, '../extension/entry.js'), [], {
      cwd: root, env, stdio: 'ignore', serviceName: `Yokai Extension ${manifest.id}`,
    });
    return {
      send: (message) => child.postMessage(message),
      kill: () => { child.kill(); },
      onMessage: (callback) => { child.on('message', callback); },
      onExit: (callback) => { child.once('exit', callback); },
    };
  },
  () => {
    snapshotTimer ??= setTimeout(() => {
      snapshotTimer = undefined;
      if (window && !window.isDestroyed() && isWorkbenchDocument(window.webContents.getURL())) {
        window.webContents.send(workbenchChanged, manager.snapshot());
      }
    }, desktopLimits.snapshotDelayMs);
  },
  credentials,
  (viewId) => {
    if (window && !window.isDestroyed() && isWorkbenchDocument(window.webContents.getURL())) {
      window.webContents.send(viewChanged, viewId);
    }
  },
  reviews,
);

/** A view outlives a folder that cannot be read; it is only told of none. */
async function folderOf(scope?: WorkspaceScope) {
  try {
    return scope && (await workspaceRoots(scope))[0];
  } catch {
    return undefined;
  }
}

export async function readView(id: string, scope: WorkspaceScope | undefined, signal: AbortSignal) {
  return manager.view(id, { folder: await folderOf(scope), signal });
}

export async function runViewAction(id: string, scope: WorkspaceScope | undefined, request: ViewActionRequest, signal: AbortSignal) {
  return manager.action(id, request, {
    folder: await folderOf(scope),
    signal,
    confirm: async (confirmation) => {
      const owner = window;
      if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable');
      if (dialogs.open) throw new YokaiError('BUSY', 'An extension dialog is already open');
      dialogs.open = true;
      try {
        return await confirmOver(owner, confirmation);
      } finally {
        dialogs.open = false;
      }
    },
  });
}

/** Runs one question at a time over the window. */
async function asking<T>(ask: (owner: BrowserWindow) => Promise<T>) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable');
  if (dialogs.open) throw new YokaiError('BUSY', 'An extension dialog is already open');
  dialogs.open = true;
  try {
    return await ask(owner);
  } finally {
    dialogs.open = false;
  }
}

/** Installs what the person agrees to, and remembers it. False when they do not. */
async function install(owner: BrowserWindow, candidate: Candidate, saved?: Trusted) {
  const { manifest, root } = candidate;
  const enabled = saved?.enabled ?? true;
  const agreed = await confirmOver(owner, extensionQuestion(candidate, saved));
  if (!agreed || owner.isDestroyed() || quitting) return false;
  manager.installTrusted(candidate);
  await trust.save({ id: manifest.id, root, hash: candidate.hash, enabled, declared: declaredBy(manifest) });
  if (!enabled) await manager.setEnabled(manifest.id, false);
  return true;
}

export async function addExample() {
  return asking(async (owner) => {
    const candidate = await discover(path.resolve(app.getAppPath(), '../../extensions/example'));
    if (!owner.isDestroyed() && !quitting) await install(owner, candidate);
    return null;
  });
}

/** Remembers a folder to look in. Nothing in it runs until it is installed and trusted. */
export async function addExtensionFolder() {
  return asking(async (owner) => {
    const chosen = (await dialog.showOpenDialog(owner,
      { title: 'Select a folder of extensions', properties: ['openDirectory'] })).filePaths[0];
    if (!chosen || owner.isDestroyed() || quitting) return null;
    const folder = await realpath(chosen);
    if (!(await scanFolder(folder)).candidates.length) {
      throw new YokaiError('NOT_FOUND', 'No extension with a readable yokai.json is in that folder');
    }
    await folders.add(folder);
    return null;
  });
}

async function requireFolder(folder: string) {
  if (!(await folders.load()).includes(folder)) throw new YokaiError('NOT_FOUND', 'That folder is not added');
}

export async function extensionLibrary(): Promise<Actions['extensionLibrary']['result']> {
  const listed = await Promise.all((await folders.load()).map(async (folder) => {
    const { candidates, unreadable } = await scanFolder(folder);
    return {
      path: folder, unreadable,
      extensions: candidates.map(({ manifest }) => ({
        id: manifest.id, name: manifest.name, version: manifest.version,
        description: manifest.description, icon: manifest.icon, adds: countContributions(manifest),
      })),
    };
  }));
  const saved = new Set((await savedTokens()).map(({ id }) => id));
  const missingTokens = process.platform !== 'darwin' ? [] : manager.snapshot().extensions
    .filter(({ id, credentialEndpoint }) => credentialEndpoint && !saved.has(id)).map(({ id }) => id);
  return { folders: listed, missingTokens };
}

export async function installExtension({ folder, id }: Actions['installExtension']['args']) {
  await requireFolder(folder);
  return asking(async (owner) => {
    const candidate = (await scanFolder(folder)).candidates.find(({ manifest }) => manifest.id === id);
    if (!candidate) throw new YokaiError('NOT_FOUND', 'That extension is no longer in the folder');
    if (!owner.isDestroyed() && !quitting) await install(owner, candidate);
    return null;
  });
}

/** Forgets the folder and uninstalls what came from it. Its files stay. */
export async function removeExtensionFolder({ folder }: Actions['removeExtensionFolder']['args']) {
  await requireFolder(folder);
  return asking(async (owner) => {
    const agreed = await confirmOver(owner, {
      title: 'Remove this folder?', details: [folder, 'Extensions installed from it are removed. Its files are kept.'],
      confirm: 'Remove folder', danger: true,
    });
    if (!agreed || quitting) return null;
    const inside = (await trust.load()).filter(({ root }) => root === folder || root.startsWith(folder + path.sep));
    const installed = new Set(manager.snapshot().extensions.map(({ id }) => id));
    for (const { id } of inside) {
      await trust.remove(id);
      if (installed.has(id)) await manager.remove(id);
    }
    await folders.remove(folder);
    return 'removed' as const;
  });
}

/** Brings back the trusted extensions. Unchanged ones load at once; a changed one asks again. */
export async function restoreExtensions() {
  const changed: { saved: Trusted; candidate: Candidate }[] = [];
  for (const saved of await trust.load()) {
    // A folder that is gone or unreadable is kept, so it returns with its folder.
    const candidate = await discover(saved.root).catch(() => undefined);
    if (!candidate || quitting) continue;
    if (candidate.manifest.id !== saved.id || candidate.hash !== saved.hash) {
      changed.push({ saved, candidate });
      continue;
    }
    manager.installTrusted(candidate);
    if (!saved.enabled) await manager.setEnabled(saved.id, false);
    // Trusted before Yokai kept this.
    if (!saved.declared) await trust.save({ ...saved, declared: declaredBy(candidate.manifest) }).catch(() => {});
  }
  for (const { saved, candidate } of changed) {
    if (quitting) return;
    await asking(async (owner) => {
      const agreed = await install(owner, candidate, saved);
      // Saying no forgets it. Closing Yokai while asked is not an answer.
      if (quitting || owner.isDestroyed()) return;
      if (!agreed || candidate.manifest.id !== saved.id) await trust.remove(saved.id);
    });
  }
}

export async function setExtensionEnabled(id: string, enabled: boolean) {
  // Stopping takes a while, so turning off is saved first: a quit in between must not undo it.
  if (!enabled) await Promise.all([trust.setEnabled(id, false), manager.setEnabled(id, false)]);
  else {
    await manager.setEnabled(id, true);
    await trust.setEnabled(id, true);
  }
}

export async function removeExtension({ id }: Actions['removeExtension']['args']) {
  const name = manager.snapshot().extensions.find((extension) => extension.id === id)?.name;
  if (!name) throw new YokaiError('NOT_FOUND', 'Extension is not installed');
  return asking(async (owner) => {
    const agreed = await confirmOver(owner, {
      title: `Remove ${name}?`, details: ['Its folder and any saved token are kept.'], confirm: 'Remove extension', danger: true,
    });
    if (!agreed || quitting) return null;
    await Promise.all([trust.remove(id), manager.remove(id)]);
    return 'removed' as const;
  });
}

/** Tokens of the extensions loaded in this run. The Keychain cannot be listed by extension otherwise. */
export async function savedTokens() {
  if (process.platform !== 'darwin') return [];
  const declared = manager.snapshot().extensions.filter(({ credentialEndpoint }) => credentialEndpoint);
  const saved = await Promise.all(declared.map(async ({ id, name }) => {
    const scope = manager.credentialScope(id);
    return await credentials.has(scope) ? { id, name, endpoint: scope.endpoint } : undefined;
  }));
  return saved.filter((entry) => entry !== undefined);
}

export async function updateExtensionCredential({ id, action }: Actions['updateExtensionCredential']['args']) {
  ensureSettingsWritable();
  const owner = window;
  if (!owner || owner.isDestroyed()) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (process.platform !== 'darwin') throw new YokaiError('FORBIDDEN', 'Extension credentials are available on macOS.');
  if (dialogs.open) throw new YokaiError('BUSY', 'Another dialog is open.');
  const scope = manager.credentialScope(id);
  dialogs.open = true;
  try {
    let token: string | null = null;
    if (action === 'set') {
      token = await promptForCredential(scope, credentialPrompts.signal);
      if (token === null) return null;
    } else {
      const agreed = await confirmOver(owner, {
        title: `Remove the saved token for ${id}?`, details: [scope.endpoint], confirm: 'Remove token', danger: true,
      });
      if (!agreed) return null;
    }
    ensureSettingsWritable();
    if (owner.isDestroyed()) throw new YokaiError('CANCELLED', 'Workbench closed.');
    credentialWrite = credentials.update(scope, token);
    await credentialWrite;
    return action === 'set' ? 'saved' : 'removed';
  } finally {
    credentialWrite = undefined;
    dialogs.open = false;
  }
}
