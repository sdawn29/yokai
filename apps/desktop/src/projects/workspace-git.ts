import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gitLimits, workspaceChangeLimits, YokaiError } from '@yokai/workbench-contract';
import type { GitAction, GitBranch, GitCommit, GitCommitChanges, GitRepository, GitResult } from '@yokai/workbench-contract';
import { gitEnvironment } from './git-environment';
import { boundedChanges, branchOf, committedText, filtersOff, git, statuses } from './workspace-changes';

const run = promisify(execFile);
const networkTimeout = 120_000;
/** A commit hook may build or test the project. */
const writeTimeout = 600_000;

/** Reads with the same hardening as the Changes tab: the repository has nothing to run. */
export const read = async (folder: string, args: string[], signal: AbortSignal) => (await git(folder, args, signal, 4 * 1024 * 1024)).toString('utf8').trim();
export const maybe = async (folder: string, args: string[], signal: AbortSignal) => read(folder, args, signal).catch(() => { signal.throwIfAborted(); return undefined; });
const lines = (text: string) => text ? text.split('\n') : [];

/**
 * Runs Git for something the person asked for, with their hooks, filters and credential helper. It never
 * prompts, so a missing sign-in fails instead of waiting.
 */
export async function write(folder: string, args: string[], signal: AbortSignal, timeout = writeTimeout) {
  const { stdout } = await run('git', ['-C', folder, '--literal-pathspecs', ...args], {
    signal, timeout, maxBuffer: 8 * 1024 * 1024,
    env: { ...gitEnvironment(), GIT_EDITOR: 'true' },
  });
  return stdout.trim();
}

/** The workspace folders grouped by the repository each is in. */
async function group(roots: readonly string[], signal: AbortSignal) {
  const found = new Map<string, { folder: string; folders: string[]; repository: boolean }>();
  for (const root of roots) {
    // Relative to the folder as it was given, so that paths under a symlinked folder keep matching.
    const up = await maybe(root, ['rev-parse', '--show-cdup'], signal);
    const folder = up === undefined ? root : path.resolve(root, up || '.');
    const entry = found.get(folder);
    if (entry) entry.folders.push(root);
    else found.set(folder, { folder, folders: [root], repository: up !== undefined });
  }
  return [...found.values()].slice(0, gitLimits.folders);
}

export async function operationOf(folder: string, signal: AbortSignal) {
  const directory = await read(folder, ['rev-parse', '--absolute-git-dir'], signal);
  const exists = (name: string) => lstat(path.join(directory, name)).then(() => true, () => false);
  if (await exists('MERGE_HEAD')) return 'merge' as const;
  if (await exists('rebase-merge') || await exists('rebase-apply')) return 'rebase' as const;
  return undefined;
}

async function describe(entry: Awaited<ReturnType<typeof group>>[number], signal: AbortSignal, busy: boolean): Promise<GitRepository> {
  const { folder, folders, repository } = entry;
  const base = { folder, folders, name: path.basename(folder) || folder, repository, ahead: 0, behind: 0,
    hasRemote: false, hasCommits: false, defaultBranch: false, conflicts: 0, changes: 0, busy };
  if (!repository) return base;
  const branch = await branchOf(folder, signal);
  const head = await maybe(folder, ['rev-parse', '--verify', '--quiet', '--short', 'HEAD'], signal);
  const upstream = branch ? await maybe(folder, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], signal) : undefined;
  const counts = upstream ? await maybe(folder, ['rev-list', '--left-right', '--count', '@{upstream}...HEAD'], signal) : undefined;
  const [behind = 0, ahead = 0] = counts?.split(/\s+/).map(Number) ?? [];
  const remotes = lines(await read(folder, ['remote'], signal));
  const main = await maybe(folder, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], signal);
  const operation = await operationOf(folder, signal);
  let changes = 0;
  let conflicts = 0;
  for (const root of folders) {
    const found = await statuses(root, signal);
    changes += found?.size ?? 0;
    conflicts += [...found?.values() ?? []].filter((status) => status === 'U').length;
  }
  return { ...base, ...(branch && { branch }), ...(head && { head }), ...(upstream && { upstream }), ahead, behind,
    hasRemote: remotes.length > 0, hasCommits: Boolean(head), ...(operation && { operation }), changes, conflicts,
    defaultBranch: Boolean(branch) && (main ? main === `origin/${branch}` : branch === 'main' || branch === 'master') };
}

export async function readRepositories(roots: readonly string[], running: readonly string[], signal: AbortSignal) {
  const found: GitRepository[] = [];
  for (const entry of await group(roots, signal)) {
    signal.throwIfAborted();
    found.push(await describe(entry, signal, running.some((root) => within(entry.folder, root) || within(root, entry.folder))));
  }
  return found;
}

export const within = (parent: string, child: string) => {
  const relative = path.relative(parent, child);
  return !relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
};

/** The repository a request names, which must be one of this workspace's own. */
export async function findRepository(roots: readonly string[], folder: string, signal: AbortSignal) {
  const entry = (await group(roots, signal)).find((item) => item.folder === folder);
  if (!entry) throw new YokaiError('NOT_FOUND', 'This folder is not part of the workspace.');
  return entry;
}

export async function readBranches(folder: string, signal: AbortSignal): Promise<GitBranch[]> {
  const current = await branchOf(folder, signal);
  const output = lines(await read(folder, ['for-each-ref', '--sort=-committerdate',
    '--format=%(refname)%09%(committerdate:unix)%09%(worktreepath)', 'refs/heads', 'refs/remotes'], signal));
  const local = new Set<string>();
  const found = output.flatMap((line): GitBranch[] => {
    const [ref = '', time = '', worktree = ''] = line.split('\t');
    const remote = ref.startsWith('refs/remotes/');
    const name = ref.replace(/^refs\/(heads|remotes)\//, '');
    if (!name || name.endsWith('/HEAD')) return [];
    if (!remote) local.add(name);
    return [{ name, remote, current: !remote && name === current, updated: Number(time) || 0,
      elsewhere: Boolean(worktree) && !remote && name !== current }];
  });
  // A remote branch that is already checked out locally is the same choice twice.
  return found.filter(({ name, remote }) => !remote || !local.has(name.slice(name.indexOf('/') + 1))).slice(0, gitLimits.branches);
}

export async function readHistory(folder: string, signal: AbortSignal): Promise<GitCommit[]> {
  const output = await maybe(folder, ['log', '--no-show-signature', `--max-count=${gitLimits.commits}`, '--format=%H%x09%ct%x09%P%x09%s'], signal);
  const upstream = await maybe(folder, ['rev-parse', '--verify', '--quiet', '@{upstream}'], signal);
  const unpushed = new Set(lines(await maybe(folder, upstream ? ['rev-list', '--max-count=1000', '@{upstream}..HEAD']
    : ['rev-list', '--max-count=1000', 'HEAD', '--not', '--remotes'], signal) ?? ''));
  return lines(output ?? '').map((line, index) => {
    const [hash = '', time = '', parents = '', ...title] = line.split('\t');
    const pushed = !unpushed.has(hash);
    return { hash, time: Number(time) || 0, title: title.join('\t').slice(0, 512), pushed,
      undoable: index === 0 && !pushed && parents.split(' ').filter(Boolean).length === 1 };
  });
}

/** What one commit changed in the workspace's folders. A merge is compared with the branch it was made on. */
export async function readCommit({ folder, folders }: { folder: string; folders: readonly string[] }, hash: string, signal: AbortSignal): Promise<GitCommitChanges> {
  const parents = await maybe(folder, ['rev-list', '--max-count=1', '--parents', hash], signal);
  if (!parents) throw new YokaiError('NOT_FOUND', 'This commit is no longer in the repository.');
  const parent = parents.split(' ')[1];
  const output = (await git(folder, ['diff-tree', '-r', '-z', '--no-commit-id', '--name-status', '--no-renames', '--ignore-submodules=all',
    ...(parent ? [parent, hash] : ['--root', hash])], signal, 4 * 1024 * 1024)).toString('utf8').split('\0');
  const changes = boundedChanges();
  for (let index = 0; index + 1 < output.length; index += 2) {
    signal.throwIfAborted();
    const name = output[index + 1]!;
    const filename = path.join(folder, name);
    if (filename.length > 4096 || !folders.some((root) => within(root, filename))) continue;
    if (changes.files.length >= workspaceChangeLimits.files) {
      changes.limited = true;
      break;
    }
    const letter = output[index]!;
    const status = letter === 'A' || letter === 'D' ? letter : 'M';
    const [before, after] = await Promise.all([
      status === 'A' ? undefined : committedText(folder, `${parent}:${name}`, signal),
      status === 'D' ? undefined : committedText(folder, `${hash}:${name}`, signal),
    ]);
    const skipped = before?.skipped ?? after?.skipped;
    changes.add({ path: filename, status, ...(before?.text !== undefined && { before: before.text }),
      ...(after?.text !== undefined && { after: after.text }), ...(skipped && { skipped }) });
  }
  return { limited: changes.limited, files: changes.files };
}

/** Paths as the repository knows them. Each must be inside one of the workspace's folders there. */
function relativePaths(folder: string, folders: readonly string[], paths: readonly string[]) {
  return paths.map((filename) => {
    const resolved = path.resolve(filename);
    if (!path.isAbsolute(filename) || !folders.some((root) => within(root, resolved)) || !within(folder, resolved)) {
      throw new YokaiError('FORBIDDEN', 'This file is outside the workspace.');
    }
    const relative = path.relative(folder, resolved);
    if (!relative || relative.split(path.sep)[0] === '.git') throw new YokaiError('FORBIDDEN', 'This path cannot be changed.');
    return relative;
  });
}

async function checkBranch(folder: string, name: string, signal: AbortSignal) {
  if (name.startsWith('-') || await maybe(folder, ['check-ref-format', '--branch', name], signal) !== name) {
    throw new YokaiError('INVALID_INPUT', `${name} is not a valid branch name.`);
  }
}

async function remoteOf(folder: string, signal: AbortSignal) {
  const remotes = lines(await read(folder, ['remote'], signal));
  const remote = remotes.includes('origin') ? 'origin' : remotes[0];
  if (!remote) throw new YokaiError('NOT_FOUND', 'This repository has no remote.');
  return remote;
}

/** Pushes the branch, publishing it when it has no upstream yet. */
async function push(folder: string, signal: AbortSignal) {
  if (await maybe(folder, ['rev-parse', '--verify', '--quiet', '@{upstream}'], signal)) return write(folder, ['push'], signal, networkTimeout);
  const branch = await branchOf(folder, signal);
  if (!branch) throw new YokaiError('INVALID_INPUT', 'Switch to a branch before pushing.');
  return write(folder, ['push', '--set-upstream', await remoteOf(folder, signal), branch], signal, networkTimeout);
}

/** The page where the host compares this branch for a pull request. */
export async function pullRequestUrl(folder: string, signal: AbortSignal) {
  const remote = await read(folder, ['remote', 'get-url', await remoteOf(folder, signal)], signal);
  const match = /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/(?:[^@/]+@)?|[^@/:]+@)([\w.-]+)(?::\d+)?[/:]([\w./-]+?)(?:\.git)?\/?$/.exec(remote);
  const branch = await branchOf(folder, signal);
  if (!match || !branch) throw new YokaiError('NOT_FOUND', 'Yokai cannot tell where this repository takes pull requests.');
  const [, host, repository] = match;
  const name = branch.split('/').map(encodeURIComponent).join('/');
  return host!.includes('gitlab') ? `https://${host}/${repository}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}`
    : `https://${host}/${repository}/compare/${name}?expand=1`;
}

export function failure(error: unknown, signal: AbortSignal): GitResult {
  signal.throwIfAborted();
  if (error instanceof YokaiError) throw error;
  const { stderr = '', stdout = '', message = '' } = error as { stderr?: string; stdout?: string; message?: string };
  const text = `${stderr}\n${stdout}`.trim() || message;
  const outcome = /Authentication failed|could not read (Username|Password)|Permission denied \(publickey|terminal prompts disabled|Host key verification failed/i.test(text) ? 'sign-in'
    : /\[rejected\]|non-fast-forward|fetch first/i.test(text) ? 'rejected'
    : /would be overwritten|commit your changes or stash|You have unstaged changes|contains uncommitted changes/i.test(text) ? 'dirty'
    : /CONFLICT|fix conflicts|could not apply/i.test(text) ? 'conflict' : 'failed';
  return { outcome, detail: text.slice(-gitLimits.detail) };
}

const writing = new Set<string>();
/** The one fetch that runs by itself, and when each repository was last fetched so. */
let background: { controller: AbortController; done: Promise<unknown> } | undefined;
const fetched = new Map<string, number>();
/** One write at a time in each of these repositories. */
export async function exclusive<T>(folders: readonly string[], run: () => Promise<T>) {
  if (folders.some((folder) => writing.has(folder))) throw new YokaiError('BUSY', 'Another Git action is running in this repository.');
  for (const folder of folders) writing.add(folder);
  try {
    // What the person asked for does not wait for a fetch they did not, nor fail on its lock.
    background?.controller.abort();
    await background?.done;
    return await run();
  } finally {
    for (const folder of folders) writing.delete(folder);
  }
}

/**
 * Fetches the workspace's repositories that are due, one after the other. A failure says nothing and waits for the next
 * time, as nobody asked. Checkouts of one repository share its time.
 */
export async function fetchDue(roots: readonly string[], minutes: number, trusted: (folder: string) => boolean, signal: AbortSignal, now = Date.now()) {
  if (background) return false;
  const controller = new AbortController();
  const stop = AbortSignal.any([signal, controller.signal]);
  const work = async () => {
    let any = false;
    for (const { folder, repository } of await group(roots, stop)) {
      if (!repository || writing.has(folder) || !trusted(folder) || !await maybe(folder, ['remote'], stop)) continue;
      const key = await read(folder, ['rev-parse', '--path-format=absolute', '--git-common-dir'], stop);
      if (now - (fetched.get(key) ?? -Infinity) < minutes * 60_000) continue;
      fetched.set(key, now);
      await write(folder, ['fetch', '--all', '--prune', '--quiet'], stop, networkTimeout).then(() => { any = true; }, () => stop.throwIfAborted());
    }
    return any;
  };
  const running = work().catch(() => false);
  background = { controller, done: running };
  try {
    return await running;
  } finally {
    background = undefined;
  }
}

/** These change files under an agent, so they wait for its turn to end. */
export const blockedWhileRunning: ReadonlySet<GitAction['type']> = new Set(['pull', 'switch', 'createBranch', 'discard', 'stash', 'unstash', 'undo', 'revert', 'abort', 'continue', 'merge']);

/** Merging has a function of its own, as it writes in two folders. */
type RunnableAction = Exclude<GitAction, { type: 'openPullRequest' | 'merge' }>;

export const runGitAction = (repository: { folder: string; folders: readonly string[] }, action: RunnableAction,
  trash: (filename: string) => Promise<void>, signal: AbortSignal) => exclusive([repository.folder], () => perform(repository, action, trash, signal));

async function perform(
  { folder, folders }: { folder: string; folders: readonly string[] },
  action: RunnableAction,
  trash: (filename: string) => Promise<void>,
  signal: AbortSignal,
): Promise<GitResult> {
  try {
    switch (action.type) {
      case 'init':
        await write(folder, ['init'], signal);
        break;
      case 'commit': {
        const files = relativePaths(folder, folders, action.paths);
        const operation = await operationOf(folder, signal);
        if (operation) throw new YokaiError('BUSY', `Finish or abort the ${operation} first.`);
        if (action.newBranch) {
          await checkBranch(folder, action.newBranch, signal);
          await write(folder, ['switch', '--create', action.newBranch], signal);
        }
        // A file removed from both the index and the folder has nothing left to add.
        const present: string[] = [];
        for (const file of files) {
          if (await lstat(path.join(folder, file)).then(() => true, () => false) || await maybe(folder, ['ls-files', '--', file], signal)) present.push(file);
        }
        if (present.length) await write(folder, ['add', '--all', '--', ...present], signal);
        await write(folder, ['commit', '--message', action.message, '--', ...files], signal);
        if (action.push) await push(folder, signal);
        break;
      }
      case 'push':
        await push(folder, signal);
        break;
      case 'pull':
        await write(folder, ['pull', ...(action.mode === 'ff' ? ['--ff-only'] : action.mode === 'rebase' ? ['--rebase'] : ['--no-rebase', '--no-edit'])], signal, networkTimeout);
        break;
      case 'fetch':
        await write(folder, ['fetch', '--all', '--prune'], signal, networkTimeout);
        break;
      case 'switch': {
        const known = (await readBranches(folder, signal)).find((item) => item.name === action.branch && item.remote === Boolean(action.remote));
        if (!known) throw new YokaiError('NOT_FOUND', 'That branch is no longer there.');
        if (action.stash) await write(folder, ['stash', 'push', '--include-untracked', '--message', `Yokai: before switching to ${known.name}`], signal);
        await write(folder, known.remote ? ['switch', '--track', known.name] : ['switch', known.name], signal);
        break;
      }
      case 'createBranch':
        await checkBranch(folder, action.branch, signal);
        await write(folder, ['switch', '--create', action.branch], signal);
        break;
      case 'discard':
        for (const file of relativePaths(folder, folders, action.paths)) {
          const tracked = await maybe(folder, ['cat-file', '-e', `HEAD:${file.split(path.sep).join('/')}`], signal) !== undefined;
          if (tracked) {
            await write(folder, ['restore', '--source=HEAD', '--staged', '--worktree', '--', file], signal);
            continue;
          }
          // A file Git has no copy of goes to the Trash, so it can be brought back. That comes first: cut short, or
          // refused by the Trash, this leaves a file that Git still lists or that is in the Trash.
          const filename = path.join(folder, file);
          if (await lstat(filename).then(() => true, () => false)) await trash(filename);
          await write(folder, ['rm', '--cached', '--force', '--ignore-unmatch', '--quiet', '--', file], signal);
        }
        break;
      case 'stash':
        await write(folder, ['stash', 'push', '--include-untracked'], signal);
        break;
      case 'unstash':
        await write(folder, ['stash', 'pop'], signal);
        break;
      case 'undo': {
        const newest = (await readHistory(folder, signal))[0];
        if (!newest?.undoable || newest.hash !== action.hash) throw new YokaiError('INVALID_INPUT', 'Only the newest commit that is not pushed can be undone.');
        await write(folder, ['reset', '--soft', 'HEAD~1'], signal);
        break;
      }
      case 'revert':
        await write(folder, ['revert', '--no-edit', action.hash], signal);
        break;
      case 'resolve':
        await write(folder, ['add', '--all', '--', ...relativePaths(folder, folders, action.paths)], signal);
        break;
      case 'continue': {
        const operation = await operationOf(folder, signal);
        if (!operation) throw new YokaiError('NOT_FOUND', 'Nothing is waiting to continue.');
        await write(folder, operation === 'merge' ? ['commit', '--no-edit'] : ['rebase', '--continue'], signal);
        break;
      }
      case 'abort': {
        const operation = await operationOf(folder, signal);
        if (!operation) throw new YokaiError('NOT_FOUND', 'Nothing is waiting to be aborted.');
        await write(folder, [operation, '--abort'], signal);
        break;
      }
    }
    return { outcome: 'done' };
  } catch (error) {
    return failure(error, signal);
  }
}

/** All that was committed since a commit, for an agent to name. */
export async function workDiff(folder: string, since: string, signal: AbortSignal) {
  const files = await read(folder, ['diff', '--name-only', '--ignore-submodules=all', since, 'HEAD'], signal);
  const diff = await git(folder, ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', since, 'HEAD'], signal, 4 * 1024 * 1024)
    .then((output) => output.toString('utf8'), () => { signal.throwIfAborted(); return ''; });
  return `Files:\n${files}\n\n${diff}`.slice(0, 12_000);
}

/** The changes to these files, for an agent to name. New files are listed by name only. */
export async function commitDiff({ folder, folders }: { folder: string; folders: readonly string[] }, paths: readonly string[], signal: AbortSignal) {
  const files = relativePaths(folder, folders, paths);
  const diff = await git(folder, ['--literal-pathspecs', 'diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', 'HEAD', '--', ...files],
    signal, 4 * 1024 * 1024, await filtersOff(folder, signal)).then((output) => output.toString('utf8'), () => { signal.throwIfAborted(); return ''; });
  return `Files:\n${files.join('\n')}\n\n${diff}`.slice(0, 12_000);
}
