import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { activityFileBytes, workspaceChangeLimits, YokaiError } from '@yokai/workbench-contract';
import type { WorkspaceChange, WorkspaceChanges } from '@yokai/workbench-contract';
import { readActivityFile } from './activity-file';

const run = promisify(execFile);

/** A repository's own config can name programs to run. These, and `filtersOff`, leave it nothing to run while reading. */
const hardening = ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'protocol.allow=never'];

export async function git(folder: string, args: string[], signal: AbortSignal, maxBuffer = 1024 * 1024, config: NodeJS.ProcessEnv = {}) {
  // GIT_DIR and its like would point these commands at another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const { stdout } = await run('git', ['-C', folder, ...hardening, ...args], {
    encoding: 'buffer', maxBuffer, signal, timeout: 10_000,
    env: { ...env, ...config, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout;
}

const names = (output: Buffer) => output.toString('utf8').split('\0').filter(Boolean);

function text(bytes: Buffer) {
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
    return decoded.includes('\0') ? undefined : decoded;
  } catch {
    return undefined;
  }
}

/**
 * Comparing a file can run the repository's filter for it, so each filter its config names is emptied.
 * The person's own filters, outside the repository, stay. Passed through the environment because a
 * filter's name may hold a `=`, which `-c` cannot carry.
 */
export async function filtersOff(folder: string, signal: AbortSignal): Promise<NodeJS.ProcessEnv> {
  // Git answers with status 1 when nothing matches.
  const output = await git(folder, ['config', '--show-scope', '--null', '--name-only', '--get-regexp',
    '^filter\\..*\\.(clean|smudge|process|required)$'], signal).catch((error: { code?: unknown }) => {
    signal.throwIfAborted();
    if (error.code === 1) return Buffer.alloc(0);
    throw error;
  });
  const entries = names(output);
  const keys = entries.filter((_, index) => index % 2 === 1 && entries[index - 1] !== 'global' && entries[index - 1] !== 'system');
  return Object.fromEntries([['GIT_CONFIG_COUNT', String(keys.length)], ...keys.flatMap((key, index) => [
    [`GIT_CONFIG_KEY_${index}`, key], [`GIT_CONFIG_VALUE_${index}`, key.endsWith('.required') ? 'false' : ''],
  ])]);
}

/** Relative paths and their status in one folder of a repository, or nothing outside one. */
export async function statuses(folder: string, signal: AbortSignal, revision = 'HEAD') {
  try {
    await git(folder, ['rev-parse', '--is-inside-work-tree'], signal);
  } catch (error) {
    signal.throwIfAborted();
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new YokaiError('NOT_FOUND', 'Git is not installed.');
    return undefined;
  }
  const committed = await git(folder, ['rev-parse', '--verify', '--quiet', 'HEAD'], signal).then(() => true, () => false);
  signal.throwIfAborted();
  const found = new Map<string, WorkspaceChange['status']>();
  if (committed) {
    // Submodules are left out: looking inside one runs Git under that repository's own config.
    const output = names(await git(folder, ['diff-index', '--name-status', '--no-renames', '--ignore-submodules=all',
      '--relative', '-z', revision], signal, 4 * 1024 * 1024, await filtersOff(folder, signal)));
    for (let index = 0; index + 1 < output.length; index += 2) {
      const status = output[index]!;
      found.set(output[index + 1]!, status === 'A' ? 'A' : status === 'D' ? 'D' : 'M');
    }
  }
  const untracked = committed ? ['--others'] : ['--cached', '--others'];
  for (const name of names(await git(folder, ['ls-files', ...untracked, '--exclude-standard', '-z'], signal, 4 * 1024 * 1024))) {
    found.set(name, 'A');
  }
  // A conflicted file is listed once for each side; its name follows the tab.
  for (const entry of names(await git(folder, ['ls-files', '--unmerged', '-z'], signal, 4 * 1024 * 1024))) {
    found.set(entry.slice(entry.indexOf('\t') + 1), 'U');
  }
  return found;
}

/** A file as Git holds it, named as `<revision>:<path>`. */
export async function committedText(folder: string, object: string, signal: AbortSignal): Promise<{ text?: string; skipped?: WorkspaceChange['skipped'] }> {
  try {
    const contents = text(await git(folder, ['cat-file', 'blob', object], signal, activityFileBytes));
    return contents === undefined ? { skipped: 'binary' } : { text: contents };
  } catch (error) {
    signal.throwIfAborted();
    return { skipped: (error as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'large' : 'unreadable' };
  }
}

/** The file as it is now. Links are not followed. */
async function currentContents(folder: string, filename: string, signal: AbortSignal): Promise<Pick<WorkspaceChange, 'after' | 'skipped'>> {
  try {
    return { after: (await readActivityFile([folder], filename, signal)).text };
  } catch (error) {
    signal.throwIfAborted();
    const code = error instanceof YokaiError ? error.code : undefined;
    return { skipped: code === 'INVALID_OUTPUT' ? 'binary'
      : code === 'INVALID_INPUT' && (await lstat(filename).catch(() => undefined))?.isFile() ? 'large' : 'unreadable' };
  }
}

/** The branch checked out, or nothing on a detached head. */
export async function branchOf(folder: string, signal: AbortSignal) {
  const name = await git(folder, ['symbolic-ref', '--quiet', '--short', 'HEAD'], signal).then((output) => output.toString('utf8').trim(), () => '');
  signal.throwIfAborted();
  return name && name.length <= 256 ? name : undefined;
}

/** Which new files Git has never seen, and which files are staged with further edits on top. */
async function flagsOf(folder: string, found: ReadonlyMap<string, WorkspaceChange['status']>, signal: AbortSignal) {
  const list = async (args: string[], config?: NodeJS.ProcessEnv) => names(await git(folder, args, signal, 4 * 1024 * 1024, config));
  const flags = new Map<string, Pick<WorkspaceChange, 'untracked' | 'partlyStaged'>>();
  for (const name of await list(['ls-files', '--others', '--exclude-standard', '-z'])) flags.set(name, { untracked: true });
  if (![...found.keys()].some((name) => !flags.has(name))) return flags;
  const config = await filtersOff(folder, signal);
  const staged = new Set(await list(['diff-index', '--cached', '--name-only', '--ignore-submodules=all', '--relative', '-z', 'HEAD'], config)
    .catch(() => { signal.throwIfAborted(); return []; }));
  for (const name of await list(['diff-files', '--name-only', '--ignore-submodules=all', '--relative', '-z'], config)) {
    if (staged.has(name) && found.get(name) !== 'U') flags.set(name, { partlyStaged: true });
  }
  return flags;
}

/** Adds files until the response is as large as it may be, and leaves out the contents of the rest. */
export function boundedChanges() {
  const files: WorkspaceChange[] = [];
  let bytes = 0;
  return {
    files,
    limited: false,
    add(file: WorkspaceChange) {
      const size = file.skipped ? 0 : Buffer.byteLength(file.before ?? '') + Buffer.byteLength(file.after ?? '');
      if (bytes + size > workspaceChangeLimits.bytes) {
        this.limited = true;
        file.skipped = 'large';
      } else bytes += size;
      if (file.skipped) {
        delete file.before;
        delete file.after;
      }
      files.push(file);
    },
  };
}

/** Compares with the last commit, or with the commit `since` names for a folder. */
export async function readWorkspaceChanges(roots: readonly string[], signal: AbortSignal, since: ReadonlyMap<string, string> = new Map()): Promise<WorkspaceChanges> {
  const changes = boundedChanges();
  const seen = new Set<string>();
  let repository = false;
  let scanned = 0;
  const branches: WorkspaceChanges['branches'] = [];
  for (const root of roots) {
    signal.throwIfAborted();
    const revision = since.get(root) ?? 'HEAD';
    const found = await statuses(root, signal, revision);
    if (!found) continue;
    repository = true;
    const flags = await flagsOf(root, found, signal);
    const branch = await branchOf(root, signal);
    branches.push({ path: root, ...(branch ? { branch } : {}) });
    for (const [name, status] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
      const filename = path.join(root, name);
      if (seen.has(filename) || filename.length > 4096) continue;
      seen.add(filename);
      if (changes.files.length >= workspaceChangeLimits.files || ++scanned > workspaceChangeLimits.scanned) {
        changes.limited = true;
        break;
      }
      const { text: before, skipped } = status === 'A' ? {} : await committedText(root, `${revision}:./${name}`, signal);
      const after = status === 'D' || skipped ? {} : await currentContents(root, filename, signal);
      const file: WorkspaceChange = { path: filename, status, ...flags.get(name), ...(before !== undefined && { before }), ...(skipped && { skipped }), ...after };
      if (!file.skipped && status === 'M' && file.before === file.after) continue;
      changes.add(file);
    }
  }
  signal.throwIfAborted();
  return { repository, limited: changes.limited, files: changes.files, branches };
}
