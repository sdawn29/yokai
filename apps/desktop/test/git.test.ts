import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { GitAction } from '@yokai/workbench-contract';
import { countChanges } from '../src/projects/open-work';
import { readWorkspaceChanges } from '../src/projects/workspace-changes';
import { commitDiff, exclusive, fetchDue, findRepository, pullRequestUrl, readBranches, readCommit, readHistory, readRepositories, runGitAction } from '../src/projects/workspace-git';
import { readGitSetup } from '../src/projects/git-setup';

const signal = new AbortController().signal;
const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];
const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...identity, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const trash = (filename: string) => rm(filename);

async function temporary(context: TestContext) {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-git-')));
  context.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

/** A repository with one commit, its identity set so that writes under test can commit. */
async function repository(context: TestContext, parent?: string, name = 'project') {
  const root = path.join(parent ?? await temporary(context), name);
  await mkdir(root, { recursive: true });
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'commit.gpgsign', 'false');
  const write = (file: string, text: string) => writeFile(path.join(root, file), text);
  await write('one.txt', 'one\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'first');
  return { root, write, file: (file: string) => path.join(root, file) };
}

async function withRemote(context: TestContext) {
  const local = await repository(context);
  const remote = path.join(path.dirname(local.root), 'remote.git');
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', remote]);
  git(local.root, 'remote', 'add', 'origin', remote);
  git(local.root, 'push', '--quiet', '--set-upstream', 'origin', 'main');
  const other = path.join(path.dirname(local.root), 'other');
  execFileSync('git', ['clone', '--quiet', remote, other]);
  return { ...local, remote, other };
}

const act = async (folder: string, action: Exclude<GitAction, { type: 'openPullRequest' | 'merge' }>) =>
  runGitAction(await findRepository([folder], folder, signal), action, trash, signal);
const state = async (folder: string) => (await readRepositories([folder], [], signal))[0]!;

test('a folder without Git can be initialized, and two folders of one repository are one', async (context) => {
  const parent = await temporary(context);
  const plain = path.join(parent, 'plain');
  const { root } = await repository(context, parent);
  await mkdir(plain);
  await mkdir(path.join(root, 'src'));
  const found = await readRepositories([plain, root, path.join(root, 'src')], [root], signal);
  assert.deepEqual(found.map(({ name, repository: isOne, folders, busy }) => ({ name, isOne, folders: folders.length, busy })),
    [{ name: 'plain', isOne: false, folders: 1, busy: false }, { name: 'project', isOne: true, folders: 2, busy: true }]);
  assert.deepEqual(await act(plain, { type: 'init' }), { outcome: 'done' });
  assert.equal((await state(plain)).repository, true);
  assert.equal((await state(plain)).hasCommits, false);
});

test('a commit records only the chosen files, and can start a branch', async (context) => {
  const { root, write, file } = await repository(context);
  await Promise.all([write('one.txt', 'two\n'), write('new.txt', 'new\n'), write('left.txt', 'left\n'), write('*.txt', 'star\n')]);
  assert.deepEqual(await act(root, { type: 'commit', paths: [file('one.txt'), file('new.txt'), file('*.txt')], message: 'second' }), { outcome: 'done' });
  assert.deepEqual(git(root, 'show', '--name-only', '--format=%s').split('\n').filter(Boolean), ['second', '*.txt', 'new.txt', 'one.txt']);
  assert.equal((await state(root)).changes, 1);
  await act(root, { type: 'commit', paths: [file('left.txt')], message: 'third', newBranch: 'feature/left' });
  assert.equal((await state(root)).branch, 'feature/left');
  await assert.rejects(act(root, { type: 'createBranch', branch: '--force' }), /not a valid branch name/);
});

test('a file outside the workspace is never committed or discarded', async (context) => {
  const { root } = await repository(context);
  for (const filename of [path.join(root, '..', 'elsewhere'), path.join(root, '.git', 'config'), 'one.txt']) {
    const result = act(root, { type: 'discard', paths: [filename] });
    await assert.rejects(result, /outside|cannot be changed/);
  }
});

test('a failing hook leaves nothing committed and says what it printed', async (context) => {
  const { root, write, file } = await repository(context);
  const hook = path.join(root, '.git', 'hooks', 'pre-commit');
  await writeFile(hook, '#!/bin/sh\necho "lint failed" >&2\nexit 1\n');
  await chmod(hook, 0o755);
  await write('one.txt', 'changed\n');
  const result = await act(root, { type: 'commit', paths: [file('one.txt')], message: 'no' });
  assert.equal(result.outcome, 'failed');
  assert.match(result.detail!, /lint failed/);
  assert.equal(git(root, 'log', '--format=%s'), 'first');
});

test('push, fetch, a rejected push and a rebase pull work against a local remote', async (context) => {
  const { root, other, write, file } = await withRemote(context);
  await write('one.txt', 'mine\n');
  assert.deepEqual(await act(root, { type: 'commit', paths: [file('one.txt')], message: 'mine', push: true }), { outcome: 'done' });
  git(other, 'pull', '--quiet');
  await writeFile(path.join(other, 'theirs.txt'), 'theirs\n');
  git(other, 'add', '.');
  git(other, 'commit', '--quiet', '-m', 'theirs');
  git(other, 'push', '--quiet');
  await write('mine.txt', 'mine\n');
  await act(root, { type: 'commit', paths: [file('mine.txt')], message: 'local' });
  assert.equal((await act(root, { type: 'push' })).outcome, 'rejected');
  await act(root, { type: 'fetch' });
  assert.deepEqual(await state(root).then(({ ahead, behind }) => ({ ahead, behind })), { ahead: 1, behind: 1 });
  assert.deepEqual(await act(root, { type: 'pull', mode: 'rebase' }), { outcome: 'done' });
  assert.deepEqual(await act(root, { type: 'push' }), { outcome: 'done' });
  assert.equal((await state(root)).ahead, 0);
});

test('switching can stash, and a new branch is published by its first push', async (context) => {
  const { root, write } = await withRemote(context);
  git(root, 'branch', 'side');
  await write('one.txt', 'uncommitted\n');
  assert.deepEqual(await act(root, { type: 'switch', branch: 'side', stash: true }), { outcome: 'done' });
  assert.equal(await readFile(path.join(root, 'one.txt'), 'utf8'), 'one\n');
  await act(root, { type: 'switch', branch: 'main' });
  await act(root, { type: 'unstash' });
  assert.equal(await readFile(path.join(root, 'one.txt'), 'utf8'), 'uncommitted\n');
  await act(root, { type: 'createBranch', branch: 'topic' });
  assert.deepEqual((await readBranches(root, signal)).filter(({ current }) => current).map(({ name }) => name), ['topic']);
  assert.equal((await act(root, { type: 'push' })).outcome, 'done');
  assert.equal((await state(root)).upstream, 'origin/topic');
});

test('discard restores tracked files and removes new ones', async (context) => {
  const { root, write, file } = await repository(context);
  await Promise.all([write('one.txt', 'changed\n'), write('new.txt', 'new\n'), write('staged.txt', 'staged\n')]);
  git(root, 'add', 'staged.txt');
  assert.deepEqual(await act(root, { type: 'discard', paths: [file('one.txt'), file('new.txt'), file('staged.txt')] }), { outcome: 'done' });
  assert.equal((await state(root)).changes, 0);
});

test('a file that cannot be moved to the Trash stays as it was', async (context) => {
  const { root, write, file } = await repository(context);
  await write('staged.txt', 'staged\n');
  git(root, 'add', 'staged.txt');
  const refused = async () => { throw new Error('No Trash here'); };
  const result = await runGitAction(await findRepository([root], root, signal), { type: 'discard', paths: [file('staged.txt')] }, refused, signal);
  assert.equal(result.outcome, 'failed');
  assert.equal(await readFile(file('staged.txt'), 'utf8'), 'staged\n');
  assert.equal(git(root, 'ls-files', 'staged.txt'), 'staged.txt');
});

test('only the newest unpushed commit can be undone, and any commit reverted', async (context) => {
  const { root, write, file } = await withRemote(context);
  await write('one.txt', 'two\n');
  await act(root, { type: 'commit', paths: [file('one.txt')], message: 'second' });
  const [newest, first] = await readHistory(root, signal);
  assert.equal(newest!.undoable, true);
  assert.equal(first!.pushed, true);
  await assert.rejects(act(root, { type: 'undo', hash: first!.hash }), /not pushed/);
  assert.deepEqual(await act(root, { type: 'undo', hash: newest!.hash }), { outcome: 'done' });
  assert.equal((await state(root)).changes, 1);
  await act(root, { type: 'commit', paths: [file('one.txt')], message: 'again' });
  const [again] = await readHistory(root, signal);
  assert.deepEqual(await act(root, { type: 'revert', hash: again!.hash }), { outcome: 'done' });
  assert.equal(await readFile(file('one.txt'), 'utf8'), 'one\n');
});

test('a commit lists what it changed inside the workspace, with the text on each side', async (context) => {
  const { root, write, file } = await repository(context);
  const first = git(root, 'rev-parse', 'HEAD');
  await mkdir(file('src'));
  await Promise.all([write('one.txt', 'two\n'), write('src/added.txt', 'new\n'), writeFile(file('src/image.bin'), Buffer.from([0, 1, 2]))]);
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'second');
  const second = git(root, 'rev-parse', 'HEAD');
  const read = async (folder: string, hash: string) => readCommit(await findRepository([folder], root, signal), hash, signal);
  assert.deepEqual(await read(root, second), { limited: false, files: [
    { path: file('one.txt'), status: 'M', before: 'one\n', after: 'two\n' },
    { path: file('src/added.txt'), status: 'A', after: 'new\n' },
    { path: file('src/image.bin'), status: 'A', skipped: 'binary' },
  ] });
  assert.deepEqual((await read(root, first)).files, [{ path: file('one.txt'), status: 'A', after: 'one\n' }]);
  // A workspace that is one folder of the repository sees only that folder.
  assert.deepEqual((await read(file('src'), second)).files.map(({ path: name }) => name), [file('src/added.txt'), file('src/image.bin')]);
  assert.deepEqual((await read(file('src'), first)).files, []);
  await assert.rejects(read(root, '0'.repeat(40)), /no longer in the repository/);

  // A merge is compared with the branch it was made on.
  git(root, 'switch', '--quiet', '--create', 'side', first);
  await write('side.txt', 'side\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'side');
  git(root, 'switch', '--quiet', 'main');
  git(root, 'merge', '--quiet', '--no-edit', 'side');
  assert.deepEqual((await read(root, git(root, 'rev-parse', 'HEAD'))).files, [{ path: file('side.txt'), status: 'A', after: 'side\n' }]);
});

test('a conflicting merge is listed, resolved and continued, or aborted', async (context) => {
  const { root, other, write, file } = await withRemote(context);
  await writeFile(path.join(other, 'one.txt'), 'theirs\n');
  git(other, 'commit', '--quiet', '-am', 'theirs');
  git(other, 'push', '--quiet');
  await write('one.txt', 'mine\n');
  await act(root, { type: 'commit', paths: [file('one.txt')], message: 'mine' });
  assert.equal((await act(root, { type: 'pull', mode: 'merge' })).outcome, 'conflict');
  assert.deepEqual(await state(root).then(({ operation, conflicts }) => ({ operation, conflicts })), { operation: 'merge', conflicts: 1 });
  assert.deepEqual(await act(root, { type: 'abort' }), { outcome: 'done' });
  await act(root, { type: 'pull', mode: 'merge' });
  await write('one.txt', 'both\n');
  await act(root, { type: 'resolve', paths: [file('one.txt')] });
  assert.deepEqual(await act(root, { type: 'continue' }), { outcome: 'done' });
  assert.equal((await state(root)).operation, undefined);
});

test('a pull request page is built from the remote, and a diff names the chosen files only', async (context) => {
  const { root, write, file } = await repository(context);
  git(root, 'remote', 'add', 'origin', 'git@github.com:acme/app.git');
  assert.equal(await pullRequestUrl(root, signal), 'https://github.com/acme/app/compare/main?expand=1');
  git(root, 'remote', 'set-url', 'origin', 'https://token@gitlab.example.com/team/app.git');
  assert.match(await pullRequestUrl(root, signal), /^https:\/\/gitlab\.example\.com\/team\/app\/-\/merge_requests\/new\?/);
  await Promise.all([write('one.txt', 'changed\n'), write('secret.txt', 'do not send\n')]);
  const diff = await commitDiff(await findRepository([root], root, signal), [file('one.txt')], signal);
  assert.match(diff, /\+changed/);
  assert.doesNotMatch(diff, /do not send|secret/);
});

test('a file staged and then edited again is marked, and a new one is untracked', async (context) => {
  const { root, write } = await repository(context);
  await write('one.txt', 'staged\n');
  git(root, 'add', 'one.txt');
  await Promise.all([write('one.txt', 'edited\n'), write('new.txt', 'new\n')]);
  const { files } = await readWorkspaceChanges([root], signal);
  assert.deepEqual(files.map(({ path: file, untracked, partlyStaged }) => [path.basename(file), untracked, partlyStaged]),
    [['new.txt', true, undefined], ['one.txt', undefined, true]]);
});

test('what is not committed is counted in files and lines, and a file that cannot be read makes the count partial', async (context) => {
  const { root, write, file } = await repository(context);
  assert.equal(await countChanges([root], signal), undefined);
  await Promise.all([write('one.txt', 'edited\nadded\n'), write('new.txt', 'a\nb\nc\n')]);
  assert.deepEqual(await countChanges([root], signal), { files: 2, added: 5, removed: 1 });
  await writeFile(file('image.bin'), Buffer.from([0, 1, 2, 0]));
  assert.equal((await countChanges([root], signal))?.partial, true);
  // A folder without Git has nothing to count.
  assert.equal(await countChanges([await temporary(context)], signal), undefined);
});

test('a background fetch waits until it is due, leaves untrusted folders alone and gives way to the person', async (context) => {
  const { root, other } = await withRemote(context);
  const behind = async () => (await state(root)).behind;
  const commit = (name: string) => {
    git(other, 'commit', '--quiet', '--allow-empty', '-m', name);
    git(other, 'push', '--quiet');
  };
  commit('two');
  const start = Date.now();
  assert.equal(await fetchDue([root], 5, () => false, signal, start), false);
  assert.equal(await behind(), 0);
  assert.equal(await fetchDue([root], 5, () => true, signal, start), true);
  assert.equal(await behind(), 1);
  commit('three');
  assert.equal(await fetchDue([root], 5, () => true, signal, start + 4 * 60_000), false);
  assert.equal(await behind(), 1);
  assert.equal(await fetchDue([root], 5, () => true, signal, start + 5 * 60_000), true);
  assert.equal(await behind(), 2);
  // A remote that never answers does not hold up what the person asks for.
  git(root, 'remote', 'set-url', 'origin', 'ssh://host.invalid/a');
  git(root, 'config', 'core.sshCommand', 'sleep 30 #');
  const waiting = fetchDue([root], 5, () => true, signal, start + 60 * 60_000);
  await new Promise((resolve) => setTimeout(resolve, 300));
  const began = Date.now();
  assert.equal(await exclusive([root], async () => 'done'), 'done');
  assert.ok(Date.now() - began < 10_000);
  assert.equal(await waiting, false);
});

test('Git says its version and who it commits as, from the person’s own configuration', async (context) => {
  const home = await temporary(context);
  const { HOME, XDG_CONFIG_HOME } = process.env;
  context.after(() => { if (XDG_CONFIG_HOME) process.env.XDG_CONFIG_HOME = XDG_CONFIG_HOME; process.env.HOME = HOME; });
  process.env.HOME = home;
  delete process.env.XDG_CONFIG_HOME;
  await writeFile(path.join(home, '.gitconfig'), '[user]\n\tname = Mika Tanaka\n\temail = mika@example.invalid\n');
  const { git: found, name, email } = await readGitSetup(signal, home);
  assert.match(found!.version, /^\d+\.\d+/);
  assert.equal(path.isAbsolute(found!.path), true);
  assert.deepEqual({ name, email }, { name: 'Mika Tanaka', email: 'mika@example.invalid' });
});
