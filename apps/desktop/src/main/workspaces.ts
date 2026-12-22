/** The folders threads work in: choosing, trusting and reading them, and their terminals. */
import path from 'node:path';
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { findRepository } from '../projects/workspace-git';
import { spawn as spawnPty } from 'node-pty';
import { shellEnv, Terminals, userShell } from '../terminal/terminals';
import type { WorkspaceScope, AgentProvider } from '@yokai/workbench-contract';
import { agentProviderNames, isExternalAgent, YokaiError } from '@yokai/workbench-contract';
import { confirmOver } from './confirmation-view';
import { isWorkbenchDocument } from '../config/constants';
import { terminalOutput } from '@yokai/workbench-contract/channels';
import { dialogs, folderTrust, ownFolders, projects, quitting, selectFolders, window } from './runtime';
import { agents } from './agents';

export async function agentRoots(provider: AgentProvider, projectId?: string, standaloneRoot?: string) {
  if (projectId) return projects.workspaces(projectId);
  if (!isExternalAgent(provider)) return [];
  if (standaloneRoot) {
    const current = await realpath(standaloneRoot).catch(() => undefined);
    if (current === standaloneRoot && (await stat(current).catch(() => undefined))?.isDirectory()) return [current];
  }
  const name = agentProviderNames[provider];
  const [folder] = (await selectFolders(`Choose a workspace for ${name}`, `Open ${name} session`)) ?? [];
  if (!folder) return;
  const root = await realpath(folder).catch(() => undefined);
  if (!root || !(await stat(root).catch(() => undefined))?.isDirectory()) throw new YokaiError('NOT_FOUND', 'The selected workspace is unavailable.');
  return [root];
}

/** Asks once for each folder before any agent runs in it. */
export async function trustFolders(roots: readonly string[]) {
  const unknown = folderTrust.untrusted(roots);
  if (!unknown.length) return true;
  const owner = window;
  if (!owner || quitting) return false;
  if (dialogs.open) throw new YokaiError('BUSY', 'A dialog is already open.');
  dialogs.open = true;
  try {
    const several = unknown.length > 1;
    const agreed = await confirmOver(owner, {
      title: several ? `Trust these ${unknown.length} folders?` : `Trust ${path.basename(unknown[0]!)}?`,
      details: unknown,
      body: 'Agents you start here, and Git actions you take, can run the folder’s own settings, hooks and MCP servers with your user account. ' +
        'Yokai asks once for each folder, for every provider. Only continue if you trust its contents.',
      confirm: several ? 'Trust folders' : 'Trust folder',
    });
    if (!agreed || owner.isDestroyed() || quitting) return false;
    await folderTrust.trust(unknown);
    return true;
  } finally {
    dialogs.open = false;
  }
}

export async function requireTrustedRoots(roots: readonly string[]) {
  if (!await trustFolders(roots)) throw new YokaiError('FORBIDDEN', 'Yokai starts agents only in folders you trust.');
}

/**
 * Reads what an agent offers in these folders. Folders that are missing or not yet trusted are replaced by an
 * empty one, so looking at a list never runs a project's settings and never asks.
 */
export async function withReadableRoots<T>(roots: string[] | undefined, read: (roots: string[]) => Promise<T>) {
  if (roots?.length && !folderTrust.untrusted(roots).length) return read(roots);
  const temporary = await mkdtemp(path.join(tmpdir(), 'yokai-agent-discovery-'));
  let folder: string | undefined;
  try {
    folder = await realpath(temporary);
    ownFolders.add(folder);
    return await read([folder]);
  } finally {
    if (folder) ownFolders.delete(folder);
    await rm(temporary, { recursive: true, force: true }).catch(() => {});
  }
}

export async function validateAgentRoots(roots: readonly string[], projectId?: string) {
  const current = projectId ? await projects.workspaces(projectId) : await Promise.all(roots.map(async (root) => {
    if (!path.isAbsolute(root)) return undefined;
    const canonical = await realpath(root).catch(() => undefined);
    return canonical && (await stat(canonical).catch(() => undefined))?.isDirectory() ? canonical : undefined;
  }));
  if (current.length !== roots.length || roots.some((root, index) => root !== current[index])) {
    throw new YokaiError('FORBIDDEN', 'The original workspace folders changed.');
  }
}

export const terminals = new Terminals({
  spawn: (file, args, options) => spawnPty(file, args, options),
  publish: (event) => {
    if (window && !window.isDestroyed() && isWorkbenchDocument(window.webContents.getURL())) window.webContents.send(terminalOutput, event);
  },
  shell: userShell(process.platform, process.env),
  env: shellEnv(process.env, process.platform),
  platform: process.platform,
});

/** The folder a thread's shell starts in, from the app's own records. */
export async function terminalFolder(sessionId: string) {
  const [folder] = await withWorkspace({ kind: 'thread', sessionId }, async (roots) => roots);
  // The thread may have been deleted while its folder was read.
  agents.workspace(sessionId);
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
  if (!folder) throw new YokaiError('NOT_FOUND', 'This thread has no folder to open a terminal in.');
  if (!await stat(folder).then((entry) => entry.isDirectory(), () => false)) throw new YokaiError('NOT_FOUND', 'The thread\'s folder is no longer there.');
  return folder;
}

export const workspaceRoots = (scope: WorkspaceScope) => withWorkspace(scope, async (roots) => roots);

/** The folders agents are working in now. */
export async function runningRoots() {
  const found = await Promise.all(agents.runningSessions().map((sessionId) => workspaceRoots({ kind: 'thread', sessionId }).catch(() => [])));
  return found.flat();
}

export async function gitRepository(scope: WorkspaceScope, folder: string, signal: AbortSignal) {
  return findRepository(await workspaceRoots(scope), folder, signal);
}

export function withWorkspace<T>(scope: WorkspaceScope, inspect: (roots: string[]) => Promise<T>) {
  const workspace = scope.kind === 'project' ? { projectId: scope.projectId, standaloneRoot: undefined } : agents.workspace(scope.sessionId);
  return workspace.projectId
    ? projects.withSourceFolders(workspace.projectId, (folders) => inspect(folders.map(({ root }) => root)))
    : inspect(workspace.standaloneRoot ? [workspace.standaloneRoot] : []);
}
