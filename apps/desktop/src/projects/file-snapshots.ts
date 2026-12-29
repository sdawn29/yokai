/**
 * Copies of the files in a folder as they were around each turn, so that what an agent changed can be put back.
 *
 * Each folder has a Git store of its own in Yokai's profile, which works on the folder without being in it: the person's
 * repository, index, branches and stashes are never written, and a folder without Git is covered too. A copy is a tree,
 * kept by a ref named after its turn, so the refs are the only record there is.
 */
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, chmod, constants, lstat, mkdir, readdir, rename, rm, rmdir, symlink, writeFile } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import { devNull, homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import { git } from './workspace-changes';
import { within } from './workspace-git';

export const snapshotLimits = {
  /** A larger file is not copied, so it cannot be put back. */
  fileBytes: 10 * 1024 * 1024,
  files: 50_000,
  totalBytes: 2 * 1024 * 1024 * 1024,
  /** How long a turn waits for its copy. Past this it starts without one. */
  waitMs: 10_000,
  /** How long a copy may go on after that, so that the next one finds most of its work done. */
  copyMs: 60_000,
} as const;

/** What a path is in a tree. The mode of a file that was only noted, not copied, is `noted`. */
export interface Entry { mode: string; id: string }
/** Git never looks for the object behind this mode, so it can stand for a file too large to copy. */
export const noted = '160000';
export interface TreeChange { path: string; before?: Entry; after?: Entry }
/** One path to change, with what to change it back to if a later one fails. */
export interface Step { store: Store; path: string; from?: Entry; to?: Entry }

const run = promisify(execFile);
const split = (output: Buffer) => output.toString('utf8').split('\0').filter(Boolean);
const nothing = '0'.repeat(40);

/** Folders inside another of the same list are covered by it. */
const outermost = (roots: readonly string[]) => [...new Set(roots)]
  .filter((root, _, all) => !all.some((other) => other !== root && within(other, root))).sort();

/** A home folder, or one above it, holds far more than a project, and reading it makes macOS ask about each part. */
const tooWide = (root: string) => within(root, homedir());

/** Over a limit, or out of time, and so it would be again. */
const tooMuch = (error: unknown) => error instanceof YokaiError ||
  error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError' || 'killed' in error && Boolean(error.killed));

/** The store of one folder. Used only while its lock is held. */
export class Store {
  constructor(readonly root: string, private readonly folder: string) {}

  /** The files as they are now. */
  async tree(signal: AbortSignal = AbortSignal.timeout(snapshotLimits.copyMs)) {
    try {
      return await this.write(signal);
    } catch (error) {
      if (signal.aborted || tooMuch(error)) throw error;
      // A crash can leave the index locked or naming objects that were never written. It is only a cache.
      await Promise.all(['index', 'index.lock'].map((name) => rm(path.join(this.folder, name), { force: true })));
      return this.write(signal);
    }
  }

  async ref(name: string) {
    return this.git(['rev-parse', '--verify', '--quiet', `refs/${name}`]).then((output) => output.toString().trim(), () => undefined);
  }

  async setRef(name: string, tree: string) {
    await this.git(['update-ref', `refs/${name}`, tree]);
  }

  async refs() {
    return (await this.git(['for-each-ref', '--format=%(refname)'])).toString().split('\n').filter(Boolean).map((name) => name.slice('refs/'.length));
  }

  async deleteRefs(names: readonly string[]) {
    if (names.length) await this.git(['update-ref', '--stdin'], names.map((name) => `delete refs/${name}\n`).join(''));
  }

  async changes(before: string, after: string): Promise<TreeChange[]> {
    if (before === after) return [];
    const output = split(await this.git(['diff-tree', '-r', '-z', '--raw', '--no-renames', '--no-ext-diff', before, after]));
    const found: TreeChange[] = [];
    for (let index = 0; index + 1 < output.length; index += 2) {
      const [oldMode, newMode, oldId, newId] = output[index]!.slice(1).split(' ');
      found.push({ path: output[index + 1]!, ...(oldId !== nothing && { before: { mode: oldMode!, id: oldId! } }), ...(newId !== nothing && { after: { mode: newMode!, id: newId! } }) });
    }
    return found;
  }

  /** Lines added and removed on the way from one tree to another. A binary file has none. */
  async counts(from: string, to: string) {
    const output = split(await this.git(['diff-tree', '-r', '-z', '--numstat', '--no-renames', '--no-ext-diff', '--no-textconv', from, to]));
    return new Map(output.flatMap((line) => {
      const [added, removed, ...name] = line.split('\t');
      return added === '-' ? [] : [[name.join('\t'), { added: Number(added), removed: Number(removed) }] as const];
    }));
  }

  /** Drops what no copy uses any more, once enough has piled up. */
  async tidy() {
    await this.git(['gc', '--auto', '--quiet'], undefined, AbortSignal.timeout(5 * 60_000));
  }

  /** Makes one path what `entry` says, or removes it. */
  async put(relative: string, entry?: Entry) {
    const filename = path.join(this.root, relative);
    if (!entry) {
      // Under a link, the file is not one of this folder's.
      if (!await this.parent(relative, false)) return;
      await rm(filename, { force: true });
      // Git keeps no empty folders, so one the agent made goes with its last file.
      for (let folder = path.dirname(filename); folder !== this.root; folder = path.dirname(folder)) {
        if (!await rmdir(folder).then(() => true, () => false)) break;
      }
      return;
    }
    const contents = await this.git(['cat-file', 'blob', entry.id]);
    if (!await this.parent(relative, true)) throw new Error('A folder on the way is not a folder');
    const current = await lstat(filename).catch(() => undefined);
    if (current?.isDirectory()) throw new Error('A folder is in the way');
    // Written beside the file and moved over it, so that it is never seen half written.
    const temporary = path.join(path.dirname(filename), `.yokai-${randomUUID()}`);
    try {
      if (entry.mode === '120000') await symlink(contents.toString('utf8'), temporary);
      else {
        await writeFile(temporary, contents, { flag: 'wx' });
        const mode = current?.isFile() ? current.mode & 0o777 : 0o644;
        await chmod(temporary, entry.mode === '100755' ? mode | ((mode & 0o444) >> 2) : mode & ~0o111);
      }
      await rename(temporary, filename);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Whether every folder above a path is a real one, making those that are missing. */
  private async parent(relative: string, make: boolean) {
    let folder = this.root;
    for (const part of relative.split('/').slice(0, -1)) {
      folder = path.join(folder, part);
      const entry = await lstat(folder).catch(() => undefined);
      if (!entry && make) await mkdir(folder);
      else if (!entry?.isDirectory()) return false;
    }
    return true;
  }

  private async write(signal: AbortSignal) {
    const names = new Set([...await this.listed(signal), ...split(await this.git(['ls-files', '-z'], undefined, signal))]);
    if (names.size > snapshotLimits.files) throw new YokaiError('INVALID_INPUT', 'This folder has too many files to copy.');
    const linked = this.linked();
    const files: string[] = [];
    /** What is not there any more, and what is only noted. */
    const others: string[] = [];
    let bytes = 0;
    const all = [...names];
    for (let start = 0; start < all.length; start += 256) {
      signal.throwIfAborted();
      await Promise.all(all.slice(start, start + 256).map(async (name) => {
        const filename = path.join(this.root, name);
        const entry = await linked(path.posix.dirname(name)) ? undefined : await lstat(filename).catch(() => undefined);
        if (entry?.isSymbolicLink()) files.push(name);
        else if (!entry?.isFile()) others.push(`0 ${nothing}\t${name}\0`);
        else if (entry.size > snapshotLimits.fileBytes || !await readable(filename, entry)) {
          others.push(`${noted} ${createHash('sha1').update(`${entry.size}:${entry.mtimeMs}`).digest('hex')}\t${name}\0`);
        } else {
          bytes += entry.size;
          files.push(name);
        }
      }));
    }
    if (bytes > snapshotLimits.totalBytes) throw new YokaiError('INVALID_INPUT', 'This folder is too large to copy.');
    if (others.length) await this.git(['update-index', '--replace', '-z', '--index-info'], others.join(''), signal);
    // One that went in the meantime is removed. One that did not change is not read again.
    if (files.length) await this.git(['update-index', '--add', '--remove', '--replace', '-z', '--stdin'], files.join('\0') + '\0', signal);
    return (await this.git(['write-tree'], undefined, signal)).toString().trim();
  }

  /** The files Git would show: those it has and new ones, without what the project or the person ignores. */
  private async listed(signal: AbortSignal) {
    const list = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
    const most = 64 * 1024 * 1024;
    const inside = await git(this.root, ['rev-parse', '--is-inside-work-tree'], signal).then((output) => output.toString().trim() === 'true', () => false);
    signal.throwIfAborted();
    // A folder that a repository around it ignores, such as one in a home folder kept in Git, stands on its own.
    if (inside && !await git(this.root, ['check-ignore', '--quiet', '.'], signal).then(() => true, () => false)) {
      return split(await git(this.root, list, signal, most));
    }
    return split(await git(this.root, [`--git-dir=${this.folder}`, `--work-tree=${this.root}`, ...list], signal, most));
  }

  /** Whether a folder is reached through a link, and so is not in this one. */
  private linked() {
    const known = new Map<string, Promise<boolean>>([['.', Promise.resolve(false)]]);
    const check = (folder: string): Promise<boolean> => {
      let answer = known.get(folder);
      if (!answer) known.set(folder, answer = check(path.posix.dirname(folder)).then(async (above) => above ||
        Boolean((await lstat(path.join(this.root, folder)).catch(() => undefined))?.isSymbolicLink())));
      return answer;
    };
    return check;
  }

  async git(args: string[], input?: string, signal: AbortSignal = AbortSignal.timeout(snapshotLimits.copyMs)) {
    // None of the person's settings apply here, so nothing of theirs runs and every byte is kept as it is.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
    const started = run('git', ['-C', this.root, `--git-dir=${this.folder}`, `--work-tree=${this.root}`,
      '-c', 'core.fsync=none', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.autocrlf=false',
      '-c', 'gc.autoDetach=false', '-c', 'gc.pruneExpire=now', ...args], {
      encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, signal,
      env: { ...env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
    });
    // Git may end before it has read everything, and says why itself.
    started.child.stdin?.on('error', () => {});
    started.child.stdin?.end(input);
    return (await started).stdout;
  }
}

async function readable(filename: string, entry: Stats) {
  if (entry.uid === process.getuid?.() && entry.mode & 0o400) return true;
  return access(filename, constants.R_OK).then(() => true, () => false);
}

/** Does every step, or none: when one fails, those before it are changed back. */
export async function applySteps(steps: readonly Step[]) {
  // What goes makes room for what comes back, such as a file where the agent made a folder.
  const ordered = [...steps].sort((a, b) => Number(Boolean(a.to)) - Number(Boolean(b.to)));
  const done: Step[] = [];
  for (const step of ordered) {
    try {
      await step.store.put(step.path, step.to);
      done.push(step);
    } catch {
      let left = 0;
      for (const { store, path: name, from } of done.reverse()) await store.put(name, from).catch(() => { left++; });
      const failed = path.basename(step.path);
      throw new YokaiError('INTERNAL', left ? `${failed} could not be written, and ${left === 1 ? '1 file' : `${left} files`} could not be changed back. Check your changes.`
        : `${failed} could not be written. No file was changed.`);
    }
  }
}

export class FileSnapshots {
  readonly #locks = new Map<string, Promise<unknown>>();
  readonly #opened = new Set<string>();
  /** Folders too large to copy. They are not tried again until Yokai restarts. */
  readonly #refused = new Set<string>();

  constructor(private readonly folder: string) {}

  /** Copies the files before a turn. False when it could not, or not in time, and the turn goes on without. */
  async before(roots: readonly string[], turnId: string, signal: AbortSignal) {
    const folders = outermost(roots);
    if (!folders.length || folders.some((root) => this.#refused.has(root) || tooWide(root))) return false;
    return this.#inTime((late) => this.use(folders, async (stores) => {
      const trees = await Promise.all(stores.map((store) => store.tree().catch((error: unknown) => {
        if (tooMuch(error)) this.#refused.add(store.root);
        throw error;
      })));
      // The agent is at work by now, so this is not what was there before it.
      if (late()) return false;
      await Promise.all(stores.map((store, index) => store.setRef(`turns/${turnId}/before`, trees[index]!)));
      return true;
    }), signal);
  }

  /** Copies the files after a turn, and says whether any changed. A turn that changed none leaves no copy. */
  async after(roots: readonly string[], turnId: string) {
    return this.#inTime((late) => this.use(outermost(roots), async (stores) => {
      const changed = await Promise.all(stores.map(async (store) => {
        const [before, after] = [await store.ref(`turns/${turnId}/before`), await store.tree()];
        if (!late()) await store.setRef(`turns/${turnId}/after`, after);
        return before !== after;
      }));
      if (changed.some(Boolean) || late()) return true;
      await Promise.all(stores.map((store) => store.deleteRefs([`turns/${turnId}/before`, `turns/${turnId}/after`])));
      return false;
    }), undefined, true).finally(() => {
      void this.use(outermost(roots), (stores) => Promise.all(stores.map((store) => store.tidy()))).catch(() => {});
    });
  }

  /** Runs `work` on the stores of these folders, with nothing else using them. */
  async use<T>(roots: readonly string[], work: (stores: Store[]) => Promise<T>): Promise<T> {
    // Always taken in the same order, so that two never wait for each other.
    const folders = outermost(roots);
    const locked = (index: number): Promise<T> => {
      const root = folders[index];
      if (root === undefined) return Promise.all(folders.map((folder) => this.#open(folder))).then(work);
      return this.#lock(this.#place(root), () => locked(index + 1));
    };
    return locked(0);
  }

  /** Lets go of the copies of turns and undos that are no longer known. A store with none left goes whole. */
  async prune(known: () => { turns: ReadonlySet<string>; sessions: ReadonlySet<string> }) {
    const names = await readdir(this.folder).catch(() => []);
    for (const name of names) {
      const place = path.join(this.folder, name);
      await this.#lock(place, async () => {
        const store = new Store(this.folder, place);
        const { turns, sessions } = known();
        const refs = await store.refs();
        const gone = refs.filter((ref) => {
          const [kind, id] = ref.split('/');
          return !(kind === 'turns' ? turns : sessions).has(id!);
        });
        if (gone.length < refs.length) return store.deleteRefs(gone);
        this.#opened.delete(place);
        await rm(place, { recursive: true, force: true });
      }).catch(() => {});
    }
  }

  #place(root: string) {
    return path.join(this.folder, createHash('sha256').update(root).digest('hex').slice(0, 32));
  }

  async #open(root: string) {
    const place = this.#place(root);
    const store = new Store(root, place);
    if (this.#opened.has(place)) return store;
    if (!await access(path.join(place, 'info', 'attributes')).then(() => true, () => false)) {
      await mkdir(path.join(place, 'info'), { recursive: true, mode: 0o700 });
      await store.git(['init', '--quiet', '--template=']);
      // Written last, as it is what says the store is whole. It outranks the project's own attributes.
      await writeFile(path.join(place, 'info', 'attributes'), '* -text -filter -ident -working-tree-encoding\n');
    }
    await rm(path.join(place, 'index.lock'), { force: true });
    this.#opened.add(place);
    return store;
  }

  #lock<T>(place: string, work: () => Promise<T>): Promise<T> {
    const next = (this.#locks.get(place) ?? Promise.resolve()).then(work, work);
    const settled = next.then(() => {}, () => {});
    this.#locks.set(place, settled);
    void settled.then(() => { if (this.#locks.get(place) === settled) this.#locks.delete(place); });
    return next;
  }

  /** Waits only so long, and never fails but for a cancellation. The work itself goes on. */
  async #inTime(work: (late: () => boolean) => Promise<boolean>, signal?: AbortSignal, otherwise = false) {
    let late = false;
    let timer: NodeJS.Timeout | undefined;
    const waited = new Promise<boolean>((resolve, reject) => {
      timer = setTimeout(() => resolve(otherwise), snapshotLimits.waitMs);
      signal?.addEventListener('abort', () => reject(new YokaiError('CANCELLED', 'The turn was stopped.')), { once: true });
    });
    try {
      signal?.throwIfAborted();
      return await Promise.race([work(() => late).catch(() => otherwise), waited]);
    } finally {
      late = true;
      clearTimeout(timer);
    }
  }
}
