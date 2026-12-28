import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { projectEnvironment } from '@yokai/workbench-contract';
import type { ProjectEnvironment } from '@yokai/workbench-contract';
import { ProjectStore } from '../src/projects/project-store';
import { createWorktrees, dropWorktrees, restoreWorktrees } from '../src/projects/worktree';
import type { Worktree } from '../src/projects/worktree';
import { prepareWorktrees, runSetup } from '../src/projects/worktree-environment';
import { WorkbenchDatabase, workbenchDatabaseName } from '../src/storage/workbench-database';

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const exists = (filename: string) => access(filename).then(() => true, () => false);
const env = { PATH: process.env.PATH ?? '/usr/bin:/bin' };
const never = new AbortController().signal;

async function setup(context: TestContext) {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-environment-')));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const repository = async (name: string) => {
    const root = path.join(folder, name);
    await mkdir(path.join(root, 'app'), { recursive: true });
    git(root, 'init', '--quiet', '-b', 'main');
    git(root, 'config', 'user.name', 'Test');
    git(root, 'config', 'user.email', 'test@example.invalid');
    git(root, 'config', 'commit.gpgsign', 'false');
    await writeFile(path.join(root, 'app', 'one.txt'), 'one\n');
    await writeFile(path.join(root, '.gitignore'), '.env*\nlocal/\nready\n');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'first');
    return root;
  };
  const base = path.join(folder, 'worktrees');
  const make = (roots: string[], environment: ProjectEnvironment, signal = never) =>
    createWorktrees(roots, base, 'Task', signal, (worktrees) => prepareWorktrees(environment, roots, worktrees, env, signal));
  return { folder, repository, base, make };
}

test('a new worktree gets its files, and then its script runs once in the primary folder', async (context) => {
  const { repository, make } = await setup(context);
  const [first, second] = [await repository('first'), await repository('second')];
  await writeFile(path.join(first, '.env'), 'A=1\n');
  await chmod(path.join(first, '.env'), 0o600);
  await mkdir(path.join(second, 'local'));
  await writeFile(path.join(second, 'local', 'key.pem'), 'test\n');
  const [one, two] = await make([first, second], { files: ['.env', 'local/key.pem', 'missing.txt'], setup: 'cat .env > ready\npwd >> ready' });

  assert.equal(await readFile(path.join(one!.checkout, 'ready'), 'utf8'), `A=1\n${one!.checkout}\n`);
  assert.equal((await stat(path.join(one!.checkout, '.env'))).mode & 0o777, 0o600);
  assert.equal(await readFile(path.join(two!.checkout, 'local', 'key.pem'), 'utf8'), 'test\n');
  assert.equal(await exists(path.join(two!.checkout, 'ready')), false);
  assert.equal(await exists(path.join(two!.checkout, '.env')), false);
  assert.equal(await exists(path.join(first, 'ready')), false);
});

test('files are read from the project folder, and one the checkout has is kept', async (context) => {
  const { repository, make } = await setup(context);
  const root = await repository('first');
  await writeFile(path.join(root, 'app', '.env'), 'app\n');
  await writeFile(path.join(root, 'app', 'one.txt'), 'uncommitted\n');
  const [worktree] = await make([path.join(root, 'app')], { files: ['.env', 'one.txt'] });
  assert.equal(await readFile(path.join(worktree!.checkout, 'app', '.env'), 'utf8'), 'app\n');
  assert.equal(await readFile(path.join(worktree!.checkout, 'app', 'one.txt'), 'utf8'), 'one\n');
});

test('a primary folder without Git is never set up in place', async (context) => {
  const { folder, repository, make } = await setup(context);
  const notes = path.join(folder, 'notes');
  await mkdir(notes);
  const [worktree] = await make([notes, await repository('first')], { setup: 'touch ready' });
  assert.deepEqual(await readdir(notes), []);
  assert.equal(await exists(path.join(worktree!.checkout, 'ready')), true);
});

test('links cannot carry files in from, or out to, the rest of the Mac', async (context) => {
  const { folder, repository, base, make } = await setup(context);
  const root = await repository('first');
  await writeFile(path.join(folder, 'private.txt'), 'private\n');
  await symlink(path.join(folder, 'private.txt'), path.join(root, '.env'));
  await assert.rejects(make([root], { files: ['.env'] }), { code: 'FORBIDDEN', message: /links to a file outside/ });

  // The commit has a link where the project now has a folder.
  const outside = path.join(folder, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(root, 'shared'));
  git(root, 'add', 'shared');
  git(root, 'commit', '--quiet', '-m', 'link');
  await rm(path.join(root, 'shared'));
  await mkdir(path.join(root, 'shared'));
  await writeFile(path.join(root, 'shared', '.env'), 'A=1\n');
  await assert.rejects(make([root], { files: ['shared/.env'] }), { code: 'FORBIDDEN', message: /folder is outside/ });
  assert.deepEqual(await readdir(outside), []);
  await assert.rejects(make([root], { files: ['app'] }), { code: 'INVALID_INPUT', message: /app is not a file/ });
  assert.deepEqual(await readdir(path.join(base, 'first')), []);
});

test('a script that fails says why and leaves no worktree or branch', async (context) => {
  const { repository, base, make } = await setup(context);
  const root = await repository('first');
  await assert.rejects(make([root], { setup: 'touch ready kept.txt\necho "\u001b[31mNo such package\u001b[0m" >&2; exit 3\necho never' }), (error: Error) => {
    assert.equal(error.message, 'The setup script failed with exit code 3: No such package');
    return true;
  });
  // The first command that fails ends the script.
  await assert.rejects(make([root], { setup: 'false\ntrue' }), /exit code 1/);
  assert.deepEqual(await readdir(path.join(base, 'first')), []);
  assert.equal(git(root, 'branch', '--list', 'yokai/*'), '');
});

test('cancelling ends the script and everything it started, and removes the worktree', { timeout: 20_000 }, async (context) => {
  const { folder, repository, base, make } = await setup(context);
  const root = await repository('first');
  const mark = path.join(folder, 'child');
  const controller = new AbortController();
  const making = make([root], { setup: `sleep 60 & echo $! > ${mark}\nwait` }, controller.signal);
  const refused = assert.rejects(making, { code: 'CANCELLED' });
  while (!(await readFile(mark, 'utf8').catch(() => '')).trim()) await delay(20);
  controller.abort();
  await refused;
  const child = Number(await readFile(mark, 'utf8'));
  await delay(100);
  assert.throws(() => process.kill(child, 0), { code: 'ESRCH' });
  assert.deepEqual(await readdir(path.join(base, 'first')), []);
  await assert.rejects(runSetup('sleep 60', root, env, never, 50), { code: 'TIMEOUT' });
});

test('a script may leave a program running without holding the thread up', { timeout: 10_000 }, async (context) => {
  const { folder } = await setup(context);
  await runSetup('sleep 5 &', folder, env, never);
});

test('a restored worktree is set up again, and stays removed when that fails', async (context) => {
  const { repository, make } = await setup(context);
  const root = await repository('first');
  await writeFile(path.join(root, '.env'), 'A=1\n');
  const environment = { files: ['.env'], setup: 'touch ready' };
  const made = await make([root], environment);
  await writeFile(path.join(made[0]!.checkout, 'work.txt'), 'work\n');
  git(made[0]!.checkout, 'add', '.');
  git(made[0]!.checkout, 'commit', '--quiet', '-m', 'work');
  const { worktrees } = await dropWorktrees(made);
  const restore = (setup: string) => restoreWorktrees(worktrees, never, (restored: readonly Worktree[]) =>
    prepareWorktrees({ ...environment, setup }, [root], restored, env, never));

  await assert.rejects(restore('echo changed > one-more.txt; exit 1'), /exit code 1/);
  assert.equal(await exists(made[0]!.checkout), false);
  const [back] = await restore('touch ready');
  assert.equal(await readFile(path.join(back!.checkout, 'work.txt'), 'utf8'), 'work\n');
  assert.equal(await readFile(path.join(back!.checkout, '.env'), 'utf8'), 'A=1\n');
  assert.equal(await exists(path.join(back!.checkout, 'ready')), true);
});

test('only files inside a project folder can be listed', () => {
  const ok = (file: string) => projectEnvironment.safeParse({ files: [file] }).success;
  for (const file of ['.env', 'apps/web/.env.local', 'a..b']) assert.equal(ok(file), true, file);
  for (const file of ['', '/etc/hosts', '~/.ssh/id', '../.env', 'a/../../b', '.git/config', 'a/.GIT/config', 'C:\\x', 'a\0b', 'a\nb']) assert.equal(ok(file), false, file);
});

test('a project keeps its environment, also in a database made before there was one', async (context) => {
  const { folder } = await setup(context);
  const profile = path.join(folder, 'profile');
  await mkdir(profile);
  const id = randomUUID();
  const old = new DatabaseSync(path.join(profile, workbenchDatabaseName));
  old.exec('CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folders TEXT NOT NULL) STRICT; PRAGMA user_version = 2;');
  old.prepare('INSERT INTO projects VALUES (?, ?, ?)').run(id, 'Old', JSON.stringify([{ id: randomUUID(), root: folder }]));
  old.close();
  const open = async () => {
    const database = new WorkbenchDatabase(profile);
    await database.initialize();
    return { database, store: new ProjectStore(database) };
  };
  const { database, store } = await open();
  assert.equal('environment' in (await store.list())[0]!, false);
  const environment = { setup: 'pnpm install', files: ['.env'], actions: [{ name: 'Dev server', command: 'pnpm dev' }] };
  assert.deepEqual((await store.setEnvironment(id, environment)).environment, environment);
  const staged = await store.stage([path.join(folder, 'profile')], []);
  const added = await store.add('New', staged.map((item) => item.id), environment);
  assert.deepEqual(added.environment, environment);
  // Changing the folders leaves it.
  assert.deepEqual((await store.update(id, (await store.list())[0]!.folders.map((item) => item.id), () => {})).environment, environment);
  database.close();
  const again = await open();
  context.after(() => again.database.close());
  assert.deepEqual(await again.store.environment(id), environment);
  assert.equal((await again.store.setEnvironment(id, {})).environment, undefined);
  assert.equal(await again.store.environment(id), undefined);
});
