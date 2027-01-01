/** A thread's own checkouts of its project's repositories, so threads do not change each other's files. */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { defaultPreferences, worktreeLimits, YokaiError } from '@yokai/workbench-contract';
import type { ThreadWorktree } from '@yokai/workbench-contract';
import { gitEnvironment } from './git-environment';
import { within } from './workspace-git';

const run = promisify(execFile);
const createTimeout = 600_000;

export type Worktree = {
  /** The top folder of the repository it was made from. */
  source: string;
  /** The top folder of the thread's own checkout. */
  checkout: string;
  /** The branch made for it. Another may be checked out there since. */
  branch: string;
  /** What it was made from. Not known of a worktree saved by an earlier version. */
  base?: { branch?: string; commit: string };
  /** Set once the checkout was removed, with what was checked out in it. */
  removed?: { branch?: string; commit: string };
};

/** Runs with the person's hooks and filters, as `git worktree` in a terminal would. It never prompts. */
async function git(folder: string, args: string[], signal?: AbortSignal, extra?: NodeJS.ProcessEnv) {
  const { stdout } = await run('git', ['-C', folder, ...args], {
    signal, timeout: createTimeout, maxBuffer: 4 * 1024 * 1024,
    env: { ...gitEnvironment(), ...extra },
  });
  return stdout.trim();
}

/** Git's own words, as only a YokaiError reaches the window. */
function gitError(error: unknown, what: string, signal?: AbortSignal) {
  if (signal?.aborted) return new YokaiError('CANCELLED', 'The worktree was cancelled.');
  if (error instanceof YokaiError) return error;
  const { stderr = '', message = '' } = error as { stderr?: string; message?: string };
  return new YokaiError('INTERNAL', `${what} ${(stderr.trim() || message).slice(-800)}`.trim());
}

const refExists = (folder: string, ref: string) => git(folder, ['show-ref', '--verify', '--quiet', ref]).then(() => true, () => false);
/** What is checked out, or nothing on a detached head. */
const currentBranch = (folder: string) => git(folder, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => undefined);
const commitOf = (folder: string, revision: string) => git(folder, ['rev-parse', '--verify', '--quiet', `${revision}^{commit}`]).catch(() => undefined);

/** The checkout or source that holds a folder. Of two repositories one inside the other, the inner one. */
const holding = (folder: string, worktrees: Iterable<Worktree>, end: 'source' | 'checkout') =>
  [...worktrees].filter((worktree) => within(worktree[end], folder)).sort((a, b) => b[end].length - a[end].length)[0];

/** The same folders, with those of a copied repository moved into its checkout. */
export const worktreeRoots = (roots: readonly string[], worktrees: readonly Worktree[] = []) => roots.map((root) => {
  const found = holding(root, worktrees, 'source');
  return found ? path.join(found.checkout, path.relative(found.source, root)) : root;
});

/** The folder a checkout's folder stands for, so that trust given to the original covers it. */
export const sourceFolder = (folder: string, worktrees: Iterable<Worktree>) => {
  const found = holding(folder, worktrees, 'checkout');
  return found ? path.join(found.source, path.relative(found.checkout, folder)) : folder;
};

/** Words that say how something is asked for, not what it is about. */
const fillers = new Set(('a an and are add be can change could create do fix for from hey i implement in into is it its let lets make me my need of on or our ' +
  'please should some that the this to up update us want we with would you').split(' '));

/** A few words of the task, as a branch name. Long runs are left out, as they are more likely keys than words. */
export function taskName(task: string) {
  const words = task.normalize('NFC').toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word && word.length <= 24);
  const telling = words.filter((word) => !fillers.has(word));
  let name = '';
  for (const word of (telling.length ? telling : words).slice(0, 4)) {
    const next = name ? `${name}-${word}` : word;
    if (next.length > 40) break;
    name = next;
  }
  return name;
}

/**
 * Makes one new branch in every repository, each at the commit given for it. Creating it is what claims the
 * name, so two threads started at once never share one.
 */
async function claimBranch(starts: ReadonlyMap<string, string>, task: string, start: string, signal?: AbortSignal) {
  const sources = [...starts.keys()];
  // Git cannot hold yokai/name beside a branch that is called yokai, so there the slashes become dashes.
  const above = start.split('/').slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join('/'));
  const blocked = (await Promise.all(sources.flatMap((source) => above.map((name) => refExists(source, `refs/heads/${name}`))))).includes(true);
  const name = (blocked ? start.replaceAll('/', '-') : start) + (taskName(task) || randomBytes(4).toString('hex'));
  for (let number = 1; ; number++) {
    signal?.throwIfAborted();
    const branch = number > 1 ? `${name}-${number}` : name;
    const made: string[] = [];
    let taken = false;
    for (const source of sources) {
      try {
        await git(source, ['branch', '--no-track', branch, starts.get(source)!]);
        made.push(source);
      } catch (error) {
        await Promise.all(made.map((folder) => git(folder, ['branch', '-D', branch]).catch(() => undefined)));
        // The name is also taken where it is a folder of other branches.
        if (!await refExists(source, `refs/heads/${branch}`) && !await git(source, ['for-each-ref', '--count=1', `refs/heads/${branch}/`])) throw error;
        taken = true;
        break;
      }
    }
    if (!taken) return branch;
  }
}

/** Undoes a checkout that was only just made, or half made. Nobody has worked in it, so it goes by force. */
async function discardNew({ source, checkout, branch }: Worktree) {
  await git(source, ['worktree', 'remove', '--force', '--force', checkout]).catch(() => undefined);
  await rm(checkout, { recursive: true, force: true }).catch(() => undefined);
  await git(source, ['worktree', 'prune']).catch(() => undefined);
  await git(source, ['branch', '-D', branch]).catch(() => undefined);
}

/** A folder for a new checkout of the repository. */
async function checkoutFolder(source: string, base: string) {
  const parent = path.join(base, path.basename(source));
  await mkdir(parent, { recursive: true, mode: 0o700 });
  return path.join(await realpath(parent), randomBytes(4).toString('hex'));
}

/** The top folder of the repository a folder is in, when it has a commit to check out. */
async function repositoryOf(folder: string, signal?: AbortSignal) {
  const found = await git(folder, ['rev-parse', '--show-toplevel'], signal).catch(() => undefined);
  if (!found) return;
  const source = await realpath(found);
  return await git(source, ['rev-parse', '--verify', '--quiet', 'HEAD'], signal).catch(() => undefined) ? source : undefined;
}

/**
 * Checks out the current commit of every repository the folders are in, on a new branch of one name.
 * Uncommitted and ignored files stay behind, and folders without a commit are worked in where they are.
 * `prepare` readies the checkouts. When it fails, none of them is kept.
 */
export async function createWorktrees(folders: readonly string[], base: string, task = '', signal?: AbortSignal,
  prepare?: (worktrees: readonly Worktree[]) => Promise<void>, prefix = defaultPreferences.branchPrefix): Promise<Worktree[]> {
  const found = await Promise.all(folders.map((folder) => repositoryOf(folder, signal)));
  const sources = [...new Set(found.filter((source) => source !== undefined))];
  if (!sources.length) throw new YokaiError('INVALID_INPUT', 'A worktree needs a Git repository with a commit.');
  const starts = new Map<string, string>();
  const bases = new Map<string, Worktree['base']>();
  const worktrees: Worktree[] = [];
  try {
    for (const source of sources) {
      const commit = await git(source, ['rev-parse', 'HEAD'], signal);
      const current = await currentBranch(source);
      starts.set(source, commit);
      bases.set(source, { ...(current && { branch: current }), commit });
    }
    const branch = await claimBranch(starts, task, prefix, signal);
    // Every branch is there already, so all of them are listed before anything can fail.
    for (const source of sources) worktrees.push({ source, checkout: await checkoutFolder(source, base), branch, base: bases.get(source) });
    for (const { source, checkout } of worktrees) await git(source, ['worktree', 'add', checkout, branch], signal);
    // A folder that was never committed would be missing from its checkout.
    const moved = worktreeRoots(folders, worktrees);
    for (const [index, folder] of moved.entries()) {
      if (folder !== folders[index] && !await realpath(folder).catch(() => undefined)) {
        throw new YokaiError('INVALID_INPUT', `${path.basename(folders[index]!)} has no committed files to check out.`);
      }
    }
    await prepare?.(worktrees);
    return worktrees;
  } catch (error) {
    await Promise.all(worktrees.map(discardNew));
    throw gitError(error, 'Git could not make the worktree.', signal);
  }
}

/** The branch its work goes back to: the one it was made from, or for an older one what the project is on. */
export async function baseBranch({ source, base }: Worktree) {
  const branch = base ? base.branch : await currentBranch(source);
  return branch && await refExists(source, `refs/heads/${branch}`) ? branch : undefined;
}

/** Whether a commit is safe without the branch: in the base, in what the base follows, or in what the project is on. */
async function isMerged(worktree: Worktree, commit: string) {
  const { source } = worktree;
  const base = await baseBranch(worktree);
  for (const ref of [...(base ? [`refs/heads/${base}`, `${base}@{upstream}`] : []), 'HEAD']) {
    if (await git(source, ['merge-base', '--is-ancestor', commit, ref]).then(() => true, () => false)) return true;
  }
  return false;
}

/** Whether a checkout's submodules hold nothing that is only there: Git keeps their commits with the checkout. */
async function submodulesAreClean(checkout: string) {
  if (await git(checkout, ['status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'])) return false;
  return !await git(checkout, ['submodule', 'foreach', '--quiet', '--recursive',
    'git rev-list --max-count=1 HEAD --branches --not --remotes && git stash list']);
}

/** A detached head whose commits no branch or tag has. They would go with the checkout. */
async function hasLooseCommits(checkout: string) {
  if (await currentBranch(checkout)) return false;
  return Boolean(await commitOf(checkout, 'HEAD')) && !await git(checkout, ['for-each-ref', '--count=1', '--contains', 'HEAD', '--format=%(refname)']);
}

const isFolder = (folder: string) => stat(folder).then((entry) => entry.isDirectory(), () => false);

async function removeCheckout({ source, checkout }: Worktree) {
  if (await isFolder(checkout) && await hasLooseCommits(checkout)) throw new YokaiError('INVALID_INPUT', 'Its commits are on no branch. Create one for them first.');
  try {
    await git(source, ['worktree', 'remove', checkout]);
  } catch (error) {
    // Git never removes a checkout with submodules unless forced, so what it would check is checked here.
    if (!/submodules/.test((error as { stderr?: string }).stderr ?? '') || !await submodulesAreClean(checkout)) throw error;
    await git(source, ['worktree', 'remove', '--force', checkout]);
  }
}

/** Deletes the branch made for a worktree once every commit on it is elsewhere. Others are the person's own. */
async function removeBranch(worktree: Worktree) {
  const tip = await commitOf(worktree.source, `refs/heads/${worktree.branch}`);
  // Git refuses while it is checked out somewhere.
  if (tip && await isMerged(worktree, tip)) await git(worktree.source, ['branch', '-D', worktree.branch]).catch(() => undefined);
}

/**
 * Removes a checkout that holds no changes, and its branch once every commit on it is elsewhere.
 * One with work in it stays, so work is never lost.
 */
export async function removeWorktree(worktree: Worktree) {
  if (!worktree.removed) await removeCheckout(worktree).catch(() => undefined);
  await removeBranch(worktree).catch(() => undefined);
}

export type WorktreeState = Pick<ThreadWorktree, 'branch' | 'made' | 'base' | 'unmerged' | 'uncommitted' | 'loose' | 'missing' | 'ignored'>;

/** What removing a checkout would leave behind or delete. */
export async function worktreeState(worktree: Worktree): Promise<WorktreeState> {
  const { source, checkout } = worktree;
  const base = await baseBranch(worktree);
  const there = await isFolder(checkout);
  const branch = there ? await currentBranch(checkout) : worktree.branch;
  const tip = there ? await commitOf(checkout, 'HEAD') : await commitOf(source, `refs/heads/${worktree.branch}`);
  const merged = !tip || await isMerged(worktree, tip);
  const unmerged = merged ? 0 : Number(await git(source, ['rev-list', '--count', tip, '--not', base ? `refs/heads/${base}` : 'HEAD']));
  const ignored = there ? (await git(checkout, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'])).split('\0')
    .filter(Boolean).map((name) => name.replace(/\/$/, '').slice(0, 512)) : [];
  return { ...(branch && { branch }), ...(branch === worktree.branch && { made: true as const }), ...(base && { base }), unmerged, uncommitted: there ? await uncommittedFiles(checkout) : 0,
    ...(there && await hasLooseCommits(checkout) && { loose: true as const }), ...(!there && { missing: true as const }),
    ignored: { count: ignored.length, names: ignored.slice(0, worktreeLimits.ignored) } };
}

/** Removes every checkout of a thread or none of them, keeping what is needed to bring them back. */
export async function dropWorktrees(worktrees: readonly Worktree[], ready: () => void = () => {}): Promise<{ worktrees: Worktree[]; commits: number; branch?: string }> {
  const states = await Promise.all(worktrees.map(worktreeState));
  if (states.some(({ uncommitted }) => uncommitted)) throw new YokaiError('INVALID_INPUT', 'Commit or discard the uncommitted files first.');
  if (states.some(({ loose }) => loose)) throw new YokaiError('INVALID_INPUT', 'Its commits are on no branch. Create one for them first.');
  ready();
  const dropped: Worktree[] = [];
  try {
    for (const [index, worktree] of worktrees.entries()) {
      const { source, checkout, branch } = worktree;
      const { missing, branch: current } = states[index]!;
      const commit = await commitOf(missing ? source : checkout, missing ? `refs/heads/${branch}` : 'HEAD') ?? worktree.base?.commit ?? await git(source, ['rev-parse', 'HEAD']);
      await removeCheckout(worktree);
      dropped.push({ ...worktree, removed: { ...(current && { branch: current }), commit } });
    }
  } catch (error) {
    for (const worktree of dropped) await restoreOne(worktree).catch(() => undefined);
    throw gitError(error, 'Git could not remove the worktree.');
  }
  for (const worktree of dropped) await removeBranch(worktree).catch(() => undefined);
  const kept = states.find(({ unmerged }) => unmerged);
  return { worktrees: dropped, commits: states.reduce((total, { unmerged }) => total + unmerged, 0), ...(kept?.branch && { branch: kept.branch }) };
}

async function restoreOne(worktree: Worktree, signal?: AbortSignal): Promise<Worktree> {
  const { source, checkout, removed, ...rest } = worktree;
  if (!removed) return worktree;
  if (!await isFolder(source)) throw new YokaiError('NOT_FOUND', `${path.basename(source)} is no longer there.`);
  await mkdir(path.dirname(checkout), { recursive: true, mode: 0o700 });
  // One whose folder was deleted by hand is still listed.
  await git(source, ['worktree', 'prune']);
  if (!removed.branch) {
    await git(source, ['worktree', 'add', '--detach', checkout, removed.commit], signal);
    return { ...rest, source, checkout };
  }
  const { branch } = removed;
  if (await refExists(source, `refs/heads/${branch}`)) {
    await git(source, ['worktree', 'add', checkout, branch], signal);
    return { ...rest, source, checkout };
  }
  // Its commits are in the base, so it goes on from there.
  const base = await baseBranch(worktree);
  const commit = await git(source, ['rev-parse', base ? `refs/heads/${base}` : 'HEAD']);
  await git(source, ['branch', '--no-track', branch, commit]);
  try {
    await git(source, ['worktree', 'add', checkout, branch], signal);
  } catch (error) {
    await discardNew({ source, checkout, branch });
    throw error;
  }
  return { ...rest, source, checkout, branch, base: { ...(base && { branch: base }), commit } };
}

/** Checks a thread's worktrees out again where they were, as an agent finds its session by its folder. */
export async function restoreWorktrees(worktrees: readonly Worktree[], signal?: AbortSignal, prepare?: (worktrees: readonly Worktree[]) => Promise<void>) {
  const restored: Worktree[] = [];
  try {
    for (const worktree of worktrees) restored.push(await restoreOne(worktree, signal));
    await prepare?.(restored);
    return restored;
  } catch (error) {
    for (const [index, worktree] of restored.entries()) {
      if (!worktrees[index]!.removed) continue;
      // Only `prepare` has written there, which Git would take for work to keep.
      await git(worktree.source, ['worktree', 'remove', '--force', worktree.checkout]).catch(() => undefined);
      await removeWorktree(worktree);
    }
    throw gitError(error, 'Git could not restore the worktree.', signal);
  }
}

const moveRef = (commit: string) => `refs/yokai/move/${commit}`;

async function temporary<T>(run: (folder: string) => Promise<T>) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-move-'));
  try {
    return await run(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** How many files have changes that are not committed, new ones included. */
export async function uncommittedFiles(folder: string) {
  const status = await git(folder, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all']);
  return status.split('\0').filter(Boolean).length;
}

/**
 * The folder's work for another Mac: a commit of everything that is not ignored on top of HEAD, bundled with
 * what origin does not have. The person's index, files and branches are left as they are.
 */
export const packWork = (folder: string, maxBytes: number) => temporary(async (scratch) => {
  const top = await git(folder, ['rev-parse', '--show-toplevel']).catch(() => undefined);
  if (!top || !await git(top, ['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => undefined)) {
    throw new YokaiError('INVALID_INPUT', 'Moving a thread needs a Git repository with a commit.');
  }
  const index = { GIT_INDEX_FILE: path.join(scratch, 'index') };
  await git(top, ['read-tree', 'HEAD'], undefined, index);
  await git(top, ['add', '--all'], undefined, index);
  const tree = await git(top, ['write-tree'], undefined, index);
  const commit = await git(top, ['-c', 'user.name=Yokai', '-c', 'user.email=yokai@localhost', 'commit-tree', tree, '-p', 'HEAD', '-m', 'Work moved by Yokai']);
  const bundle = path.join(scratch, 'bundle');
  await git(top, ['update-ref', moveRef(commit), commit]);
  try {
    await git(top, ['bundle', 'create', bundle, moveRef(commit), '--not', '--remotes=origin']);
  } finally {
    await git(top, ['update-ref', '-d', moveRef(commit)]);
  }
  const bytes = await readFile(bundle);
  if (bytes.length > maxBytes) {
    throw new YokaiError('INVALID_INPUT', `The changes are too large to move (over ${Math.floor(maxBytes / 1024 / 1024)} MB). Commit and push them first.`);
  }
  return { commit, bundle: bytes.toString('base64') };
});

/**
 * Puts packed work in a new worktree on a new branch, uncommitted again. What arrives is another Mac's,
 * so none of this repository's hooks run over it.
 */
export const unpackWork = (folder: string, base: string, work: { commit: string; bundle: string }, task = '', signal?: AbortSignal,
  prefix = defaultPreferences.branchPrefix) => temporary(async (scratch) => {
  const found = await git(folder, ['rev-parse', '--show-toplevel'], signal).catch(() => undefined);
  if (!found) throw new YokaiError('INVALID_INPUT', 'Moving a thread needs a Git repository.');
  const source = await realpath(found);
  const bundle = path.join(scratch, 'bundle');
  await writeFile(bundle, Buffer.from(work.bundle, 'base64'), { mode: 0o600 });
  // The commits the work stands on may only be on origin so far.
  await git(source, ['fetch', '--quiet', 'origin'], signal).catch(() => undefined);
  await git(source, ['-c', 'transfer.fsckObjects=true', 'fetch', '--quiet', '--no-tags', bundle, moveRef(work.commit)], signal).catch(() => {
    throw new YokaiError('INVALID_INPUT', 'This repository lacks commits the work needs. Fetch origin here, then try again.');
  });
  const start = await git(source, ['rev-parse', `${work.commit}~1`]);
  const onto = await currentBranch(source);
  const quiet = ['-c', 'core.hooksPath=/dev/null'];
  let worktree: Worktree | undefined;
  try {
    const branch = await claimBranch(new Map([[source, work.commit]]), task, prefix, signal);
    worktree = { source, checkout: await checkoutFolder(source, base), branch, base: { ...(onto && { branch: onto }), commit: start } };
    await git(source, [...quiet, 'worktree', 'add', worktree.checkout, branch], signal);
    await git(worktree.checkout, [...quiet, 'reset', '--quiet', '--mixed', 'HEAD~1'], signal);
    return worktree;
  } catch (error) {
    if (worktree) await discardNew(worktree);
    throw gitError(error, 'Git could not make the worktree.', signal);
  }
});
