/** Trusted extensions and their saved tokens. */
import path from 'node:path';
import { createHash } from 'node:crypto';
import { app, dialog, utilityProcess } from 'electron';
import { discover } from '../extension/discovery';
import { programEnvironment } from '../extension/program-environment';
import { CredentialBroker } from '../extension/credential-broker';
import { macKeychain } from '../extension/keychain';
import { promptForCredential } from './credential-prompt';
import { ExtensionManager } from '../extension/manager';
import { YokaiError } from '@yokai/workbench-contract';
import type { Actions, ViewActionRequest, WorkspaceScope } from '@yokai/workbench-contract';
import { confirmOver } from './confirmation-view';
import { desktopLimits, isWorkbenchDocument, setupConfig } from '../config/constants';
import { viewChanged, workbenchChanged } from '@yokai/workbench-contract/channels';
import { dialogs, ensureSettingsWritable, quitting, window } from './runtime';
import { workspaceRoots } from './workspaces';

let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

const profileKey = createHash('sha256').update(app.getPath('userData')).digest('hex');
const credentials = new CredentialBroker(macKeychain(profileKey));
export const credentialPrompts = new AbortController();
export let credentialWrite: Promise<void> | undefined;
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

export async function addExtension(useExample: boolean) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable');
  if (dialogs.open) throw new YokaiError('BUSY', 'An extension dialog is already open');
  dialogs.open = true;
  try {
    const root = useExample
      ? path.resolve(app.getAppPath(), '../../extensions/example')
      : (await dialog.showOpenDialog(owner, { title: 'Select an extension folder', properties: ['openDirectory'] })).filePaths[0];
    if (!root || owner.isDestroyed() || quitting) return null;
    const candidate = await discover(root);
    if (owner.isDestroyed() || quitting) return null;
    const agreed = await confirmOver(owner, {
      title: `Trust ${candidate.manifest.name}?`,
      details: [`${candidate.manifest.id}  •  ${candidate.manifest.version}`, candidate.root],
      body: 'Allow this folder to run code with your user account until Yokai exits. Only continue if you trust its contents.',
      confirm: 'Trust for this session',
    });
    if (agreed && !owner.isDestroyed() && !quitting) manager.installTrusted(candidate);
    return null;
  } finally {
    dialogs.open = false;
  }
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
