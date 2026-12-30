/** The folders threads work in: choosing, trusting and reading them, and their terminals. */
import path from 'node:path';
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { folderQuestion } from '../projects/folder-question';
import type { TrustCause } from '../projects/folder-question';
import { createThreadFolder } from '../projects/thread-folders';
import { findRepository } from '../projects/workspace-git';
import { sourceFolder, worktreeRoots } from '../projects/worktree';
import type { Worktree } from '../projects/worktree';
import { spawn as spawnPty } from 'node-pty';
import { reportingEnv } from '../terminal/shell-hooks';
import { shellEnv, Terminals, userShell } from '../terminal/terminals';
import type { WorkspaceScope, AgentProvider } from '@yokai/workbench-contract';
import { agentProviderNames, isExternalAgent, YokaiError } from '@yokai/workbench-contract';
import { publish, withDialog } from './host';
import { terminalOutput } from '@yokai/workbench-contract/channels';
import { dataFolder, folderTrust, ownFolders, projects, quitting, selectFolders } from './runtime';
import { agents } from './agents';

/** A project's folders as one thread sees them. A checkout that was removed is reported, not replaced. */
async function inWorktree(roots: string[], worktrees?: Worktree[]) {
  if (!worktrees) return roots;
  if (worktrees.some(({ removed }) => removed)) throw new YokaiError('NOT_FOUND', 'This thread’s worktree was removed. Restore it to go on.');
  const moved = worktreeRoots(roots, worktrees);
  for (const folder of moved) {
    if (!await stat(folder).then((entry) => entry.isDirectory(), () => false)) throw new YokaiError('NOT_FOUND', 'This thread\'s worktree is no longer there.');
  }
  return moved;
}

/** A thread's own folders, or for a new one the project's. */
async function projectRoots(projectId: string, folders?: readonly string[]) {
  return folders ? projects.check(folders) : projects.workspaces(projectId);
}

export async function agentRoots(provider: AgentProvider, projectId?: string, standaloneRoot?: string, worktrees?: Worktree[], folders?: readonly string[]) {
  if (projectId) return inWorktree(await projectRoots(projectId, folders), worktrees);
  if (!isExternalAgent(provider)) return [];
  // A thread with no project starts in a folder of its own. One whose folder has gone asks where to go on.
  if (!standaloneRoot) return [await createThreadFolder()];
  const current = await realpath(standaloneRoot).catch(() => undefined);
  if (current === standaloneRoot && (await stat(current).catch(() => undefined))?.isDirectory()) return [current];
  const name = agentProviderNames[provider];
  const [folder] = (await selectFolders(`Choose a workspace for ${name}`, `Open ${name} session`)) ?? [];
  if (!folder) return;
  const root = await realpath(folder).catch(() => undefined);
  if (!root || !(await stat(root).catch(() => undefined))?.isDirectory()) throw new YokaiError('NOT_FOUND', 'The selected workspace is unavailable.');
  return [root];
}

/** Asks once for each folder before any agent or Git action runs in it, saying what `cause` would run. */
export async function trustFolders(roots: readonly string[], cause: TrustCause) {
  // A thread's checkout is covered by the trust given to the folder it was made from.
  const worktrees = agents.worktrees();
  const unknown = folderTrust.untrusted(roots.map((root) => sourceFolder(root, worktrees)));
  if (!unknown.length) return true;
  if (quitting) return false;
  return withDialog(async (host, signal) => {
    const question = await folderQuestion(unknown, cause, roots.length > unknown.length);
    if (signal.aborted || quitting) return false;
    const agreed = await host.confirm(question);
    if (!agreed || signal.aborted || quitting) return false;
    await folderTrust.trust(unknown);
    return true;
  }, 'A dialog is already open.');
}

export async function requireTrustedRoots(roots: readonly string[], cause: TrustCause) {
  if (!await trustFolders(roots, cause)) throw new YokaiError('FORBIDDEN', 'Yokai starts agents only in folders you trust.');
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

export async function validateAgentRoots(roots: readonly string[], projectId?: string, worktrees?: Worktree[], folders?: readonly string[]) {
  const current = projectId ? await inWorktree(await projectRoots(projectId, folders), worktrees) : await Promise.all(roots.map(async (root) => {
    if (!path.isAbsolute(root)) return undefined;
    const canonical = await realpath(root).catch(() => undefined);
    return canonical && (await stat(canonical).catch(() => undefined))?.isDirectory() ? canonical : undefined;
  }));
  if (current.length !== roots.length || roots.some((root, index) => root !== current[index])) {
    throw new YokaiError('FORBIDDEN', 'The original workspace folders changed.');
  }
}

export const terminals = new Terminals({
  spawn: (file, args, options) => spawnPty(file, args, { ...options, env: reportingEnv(file, options.env, path.join(dataFolder, 'shell')) }),
  publish: (event) => publish.event(terminalOutput, event),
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
    ? projects.withSourceFolders(workspace.projectId, (folders) => inspect(worktreeRoots(
      ('folders' in workspace ? workspace.folders : undefined) ?? folders.map(({ root }) => root),
      'worktrees' in workspace ? workspace.worktrees : undefined)))
    : inspect(workspace.standaloneRoot ? [workspace.standaloneRoot] : []);
}
