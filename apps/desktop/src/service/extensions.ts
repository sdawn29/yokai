/** Trusted extensions and their saved tokens. */
import path from 'node:path';
import { createHash } from 'node:crypto';
import { discover } from '../extension/discovery';
import type { Candidate } from '../extension/discovery';
import type { Trusted } from '../extension/trust-store';
import { TrustStore } from '../extension/trust-store';
import { declaredBy, extensionQuestion } from '../extension/trust-question';
import { programEnvironment } from '../extension/program-environment';
import { confines } from '../extension/sandbox';
import { startExtensionHost } from '../extension/start-host';
import { CredentialBroker } from '../extension/credential-broker';
import { macKeychain } from '../extension/keychain';
import { promptForCredential } from './credential-prompt';
import { ExtensionManager } from '../extension/manager';
import { createReviews } from '../agents/review-run';
import { withReviewCheckout } from '../projects/review-checkout';
import { agents } from './agents';
import { YokaiError } from '@yokai/workbench-contract';
import type { Actions, ViewActionRequest, WorkspaceScope } from '@yokai/workbench-contract';
import { publish, withDialog } from './host';
import type { Host } from './host';
import { desktopLimits, setupConfig } from '../config/constants';
import { viewChanged, workbenchChanged } from '@yokai/workbench-contract/channels';
import { ensureSettingsWritable, quitting } from './runtime';
import { workspaceRoots } from './workspaces';
import { reviewModels } from './model-catalogs';
import { launch } from './launch';

let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

const profileKey = createHash('sha256').update(launch().profile).digest('hex');
export const trust = new TrustStore(path.join(launch().profile, 'trusted-extensions.json'));
const gitlabRoot = path.resolve(launch().appFolder, '../../extensions/gitlab');
const credentials = new CredentialBroker(macKeychain(profileKey));
export const credentialPrompts = new AbortController();
export let credentialWrite: Promise<void> | undefined;
export const reviews = createReviews({
  agents: () => agents.reviewers(),
  models: (id) => reviewModels(id),
  external: (id) => agents.externalFactory(id),
  native: (id) => agents.nativeModel(id),
  confirm: (question) => asking((host) => host.confirm(question)),
  checkout: withReviewCheckout,
  write: (instructions, signal) => agents.writeText(instructions, signal),
});
export const manager = new ExtensionManager(
  async ({ root, manifest }) => {
    const env = await programEnvironment(manifest.programs, process.env,
      setupConfig.fallbackDirectories, setupConfig.systemDirectories);
    return startExtensionHost(root, env, launch().helper, confines(manifest));
  },
  () => {
    snapshotTimer ??= setTimeout(() => {
      snapshotTimer = undefined;
      publish.event(workbenchChanged, manager.snapshot());
    }, desktopLimits.snapshotDelayMs);
  },
  credentials,
  (viewId) => publish.event(viewChanged, viewId),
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
    confirm: (confirmation) => asking((host) => host.confirm(confirmation)),
  });
}

/** Runs one question at a time over the window. */
function asking<T>(ask: (host: Host, signal: AbortSignal) => Promise<T>) {
  return withDialog(ask, 'An extension dialog is already open');
}

/** Installs what the person agrees to, and remembers it. False when they do not. */
async function install(host: Host, signal: AbortSignal, candidate: Candidate, saved?: Trusted) {
  const { manifest, root } = candidate;
  const enabled = saved?.enabled ?? true;
  const agreed = await host.confirm(extensionQuestion(candidate, saved));
  if (!agreed || signal.aborted || quitting) return false;
  manager.installTrusted(candidate);
  await trust.save({ id: manifest.id, root, hash: candidate.hash, enabled, declared: declaredBy(manifest) });
  if (!enabled) await manager.setEnabled(manifest.id, false);
  return true;
}

export async function enableGitLab() {
  return asking(async (host, signal) => {
    const candidate = await discover(gitlabRoot);
    if (candidate.manifest.id !== 'yokai.gitlab' || candidate.root !== gitlabRoot) throw new YokaiError('FORBIDDEN', 'Invalid GitLab installation');
    if (!signal.aborted && !quitting) await install(host, signal, candidate);
    return null;
  });
}

/** Brings back the trusted extensions. Unchanged ones load at once; a changed one asks again. */
export async function restoreExtensions() {
  const changed: { saved: Trusted; candidate: Candidate }[] = [];
  for (const saved of await trust.load()) {
    if (saved.id !== 'yokai.gitlab' || saved.root !== gitlabRoot) continue;
    // A folder that is gone or unreadable is kept, so it returns with its folder.
    const candidate = await discover(saved.root).catch(() => undefined);
    if (!candidate || candidate.root !== gitlabRoot || candidate.manifest.id !== saved.id || quitting) continue;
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
    await asking(async (host, signal) => {
      const agreed = await install(host, signal, candidate, saved);
      // Saying no forgets it. Closing Yokai while asked is not an answer.
      if (quitting || signal.aborted) return;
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
  return asking(async (host) => {
    const agreed = await host.confirm({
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
  if (process.platform !== 'darwin') throw new YokaiError('FORBIDDEN', 'Extension credentials are available on macOS.');
  return withDialog(async (host, signal) => {
    const scope = manager.credentialScope(id);
    try {
      let token: string | null = null;
      if (action === 'set') {
        token = await promptForCredential(scope, credentialPrompts.signal);
        if (token === null) return null;
      } else {
        const agreed = await host.confirm({
          title: `Remove the saved token for ${id}?`, details: [scope.endpoint], confirm: 'Remove token', danger: true,
        });
        if (!agreed) return null;
      }
      ensureSettingsWritable();
      if (signal.aborted) throw new YokaiError('CANCELLED', 'Workbench closed.');
      credentialWrite = credentials.update(scope, token);
      await credentialWrite;
      return action === 'set' ? 'saved' as const : 'removed' as const;
    } finally {
      credentialWrite = undefined;
    }
  });
}
