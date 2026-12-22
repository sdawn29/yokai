/** A copy of one commit for an agent to read. It is someone else's code, so nothing in it may run or configure anything. */
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import { filtersOff, hardening } from './workspace-changes';

const run = promisify(execFile);
const prefix = 'yokai-review-';
/** Settings and instructions the providers load from a folder. Compared in lower case. */
const agentNames = new Set(['.git', '.claude', '.codex', '.cursor', '.grok', '.agents', '.mcp.json', '.cursorrules',
  'agents.md', 'agents.override.md', 'agents.local.md', 'agent.md', 'claude.md', 'claude.local.md', 'grok.md']);

async function clean(folder: string) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const at = path.join(folder, entry.name);
    if (agentNames.has(entry.name.toLowerCase())) await rm(at, { recursive: true, force: true });
    else if (entry.isDirectory()) await clean(at);
  }
}

export async function withReviewCheckout<T>(repository: string, commit: string, signal: AbortSignal, use: (folder: string) => Promise<T>) {
  if (!/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(commit)) throw new YokaiError('INVALID_INPUT', 'A review needs a full commit id.');
  const root = await realpath(await mkdtemp(path.join(tmpdir(), prefix)));
  try {
    const folder = path.join(root, 'code');
    // An index of its own, so the person's index and working copy are not touched, and nothing is registered.
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
      ...await filtersOff(repository, signal), GIT_INDEX_FILE: path.join(root, 'index'), GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
    const git = (...args: string[]) => run('git', ['-C', repository, ...hardening, '-c', 'core.symlinks=false', ...args],
      { env, signal, timeout: 120_000, maxBuffer: 1024 * 1024 });
    await git('read-tree', commit);
    await git('checkout-index', '--all', '--force', `--prefix=${folder}/`);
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
