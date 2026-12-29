/** A copy of one commit for an agent to read. It is someone else's code, so nothing in it may run or configure anything. */
import { execFile } from 'node:child_process';
import { devNull, tmpdir } from 'node:os';
import { mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import { appId } from '../shared/app-name';
import { git } from './workspace-changes';

const run = promisify(execFile);
const prefix = `${appId}-review-`;
/** Settings and instructions the providers load from a folder. Compared in lower case. */
const agentNames = new Set(['.git', '.claude', '.codex', '.cursor', '.grok', '.agents', '.mcp.json', '.cursorrules',
  'agents.md', 'agents.override.md', 'agents.local.md', 'agent.md', 'claude.md', 'claude.local.md', 'grok.md']);

const remove = (at: string) => rm(at, { recursive: true, force: true });
/** As a disk that ignores case compares names, which also takes `\u017f` for `s`. */
const folded = (name: string) => name.normalize('NFKC').toUpperCase().toLowerCase();

async function clean(folder: string) {
  // By name too: whatever the disk itself takes to be one of these is what an agent would open.
  for (const name of agentNames) await remove(path.join(folder, name));
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const at = path.join(folder, entry.name);
    if (agentNames.has(folded(entry.name))) await remove(at);
    else if (entry.isDirectory()) await clean(at);
  }
}

export async function withReviewCheckout<T>(repository: string, commit: string, signal: AbortSignal, use: (folder: string) => Promise<T>) {
  if (!/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(commit)) throw new YokaiError('INVALID_INPUT', 'A review needs a full commit id.');
  const root = await realpath(await mkdtemp(path.join(tmpdir(), prefix)));
  try {
    const folder = path.join(root, 'code');
    const objects = (await git(repository, ['rev-parse', '--path-format=absolute', '--git-path', 'objects'], signal)).toString('utf8').trim();
    // An empty repository of our own that borrows the person's objects. No configuration of the repository
    // or the person is read, so no filter or hook exists, and nothing can be written to the repository.
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
      GIT_DIR: path.join(root, 'git'), GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: '1',
      GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' };
    const own = (...args: string[]) => run('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.symlinks=false',
      '-c', `core.attributesFile=${devNull}`, ...args], { cwd: root, env, signal, timeout: 120_000, maxBuffer: 1024 * 1024 });
    await own('init', '--quiet', '--bare', '--template=', ...(commit.length === 64 ? ['--object-format=sha256'] : []));
    await mkdir(folder);
    await own(`--work-tree=${folder}`, 'read-tree', commit);
    await own(`--work-tree=${folder}`, 'checkout-index', '--all', '--force');
    await clean(folder);
    signal.throwIfAborted();
    return await use(folder);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** For folders a quit or a crash left behind. ponytail: assumes one Yokai at a time reviews. */
export async function removeLeftoverReviews() {
  const names = await readdir(tmpdir());
  await Promise.all(names.filter((name) => name.startsWith(prefix))
    .map((name) => rm(path.join(tmpdir(), name), { recursive: true, force: true }).catch(() => {})));
}
