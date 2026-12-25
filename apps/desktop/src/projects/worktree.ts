/** A thread's own checkout of its project's repository, so threads do not change each other's files. */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';

const run = promisify(execFile);
const createTimeout = 600_000;

export type Worktree = {
  /** The top folder of the repository it was made from. */
  source: string;
  /** The top folder of the thread's own checkout. */
  checkout: string;
  branch: string;
};

/** Runs with the person's hooks and filters, as `git worktree` in a terminal would. It never prompts. */
async function git(folder: string, args: string[], signal?: AbortSignal, extra?: NodeJS.ProcessEnv) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_') || /^GIT_(SSH|SSH_COMMAND|ASKPASS)$/.test(name)));
  const { stdout } = await run('git', ['-C', folder, ...args], {
    signal, timeout: createTimeout, maxBuffer: 4 * 1024 * 1024,
    env: { ...env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...extra },
  });
  return stdout.trim();
}

const inside = (parent: string, child: string) => {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

/** The same folders, with those of the worktree's repository moved into its checkout. */
export const worktreeRoots = (roots: readonly string[], worktree?: Worktree) => worktree
  ? roots.map((root) => inside(worktree.source, root) ? path.join(worktree.checkout, path.relative(worktree.source, root)) : root)
  : [...roots];

/** The folder a checkout's folder stands for, so that trust given to the original covers it. */
export const sourceFolder = (folder: string, worktrees: Iterable<Worktree>) => {
  for (const { source, checkout } of worktrees) {
    if (inside(checkout, folder)) return path.join(source, path.relative(checkout, folder));
  }
  return folder;
};

/** Checks out the current commit on a new branch. Uncommitted and ignored files stay behind. */
export async function createWorktree(folder: string, base: string, signal?: AbortSignal): Promise<Worktree> {
  const found = await git(folder, ['rev-parse', '--show-toplevel'], signal).catch(() => undefined);
  if (!found) throw new YokaiError('INVALID_INPUT', 'A worktree needs a Git repository.');
  const source = await realpath(found);
  if (!await git(source, ['rev-parse', '--verify', '--quiet', 'HEAD'], signal).catch(() => undefined)) {
    throw new YokaiError('INVALID_INPUT', 'A worktree needs a repository with a commit.');
  }
  const id = randomBytes(4).toString('hex');
  const parent = path.join(base, path.basename(source));
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const checkout = path.join(await realpath(parent), id);
  const branch = `yokai/${id}`;
  await git(source, ['worktree', 'add', '-b', branch, checkout, 'HEAD'], signal);
  const worktree = { source, checkout, branch };
  // A folder of the project that was never committed would be missing from the checkout.
  if (!await realpath(worktreeRoots([folder], worktree)[0]!).catch(() => undefined)) {
    await removeWorktree(worktree);
    throw new YokaiError('INVALID_INPUT', 'This project folder has no committed files to check out.');
  }
  return worktree;
}

/**
 * Removes a checkout that holds no changes, and its branch once every commit on it is elsewhere.
 * Git refuses both otherwise, and nothing is forced, so work is never lost.
 */
export async function removeWorktree({ source, checkout, branch }: Worktree) {
  await git(source, ['worktree', 'remove', checkout]).catch(() => undefined);
  await git(source, ['branch', '-d', branch]).catch(() => undefined);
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
export const unpackWork = (folder: string, base: string, work: { commit: string; bundle: string }, signal?: AbortSignal) => temporary(async (scratch) => {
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
  const id = randomBytes(4).toString('hex');
  const parent = path.join(base, path.basename(source));
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const checkout = path.join(await realpath(parent), id);
  const branch = `yokai/${id}`;
  const quiet = ['-c', 'core.hooksPath=/dev/null'];
  await git(source, [...quiet, 'worktree', 'add', '-b', branch, checkout, work.commit], signal);
  await git(checkout, [...quiet, 'reset', '--quiet', '--mixed', 'HEAD~1'], signal);
  return { source, checkout, branch };
});
