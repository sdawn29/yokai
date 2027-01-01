import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { parseStoredThreads, storedThread } from '../src/agents/history';
import { AgentSessions } from '../src/agents/sessions';
import type { AgentThread } from '../src/agents/adapter';
import { createWorktrees, packWork, removeWorktree, sourceFolder, taskName, uncommittedFiles, unpackWork, worktreeRoots } from '../src/projects/worktree';
import { FolderTrust } from '../src/projects/folder-trust';

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const exists = (filename: string) => access(filename).then(() => true, () => false);
/** The one checkout of a folder in one repository. */
const createWorktree = async (folder: string, base: string) => (await createWorktrees([folder], base))[0]!;

async function setup(context: TestContext) {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-worktree-')));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, 'project');
  await mkdir(path.join(root, 'app'), { recursive: true });
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'commit.gpgsign', 'false');
  await writeFile(path.join(root, 'app', 'one.txt'), 'one\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'first');
  return { folder, root, base: path.join(folder, 'worktrees') };
}

test('a worktree is a checkout of the last commit on its own branch', async (context) => {
  const { root, base } = await setup(context);
  await writeFile(path.join(root, 'app', 'one.txt'), 'changed\n');
  const worktree = await createWorktree(path.join(root, 'app'), base);

  assert.equal(worktree.source, root);
  assert.equal(git(worktree.checkout, 'branch', '--show-current'), worktree.branch);
  assert.match(worktree.branch, /^yokai\/[0-9a-f]{8}$/);
  // The uncommitted change stays in the original.
  assert.equal(await readFile(path.join(worktree.checkout, 'app', 'one.txt'), 'utf8'), 'one\n');
  const [moved, other] = worktreeRoots([path.join(root, 'app'), '/elsewhere'], [worktree]);
  assert.equal(moved, path.join(worktree.checkout, 'app'));
  assert.equal(other, '/elsewhere');
  assert.equal(sourceFolder(moved!, [worktree]), path.join(root, 'app'));
});

test('a folder without a committed Git repository has no worktree', async (context) => {
  const { folder, root, base } = await setup(context);
  await assert.rejects(createWorktree(folder, base), /needs a Git repository/);
  await mkdir(path.join(root, 'empty'));
  await assert.rejects(createWorktree(path.join(root, 'empty'), base), /no committed files/);
  assert.equal(git(root, 'branch', '--list', 'yokai/*'), '');
});

test('removing a worktree never loses work', async (context) => {
  const { root, base } = await setup(context);
  const clean = await createWorktree(root, base);
  await removeWorktree(clean);
  assert.equal(await exists(clean.checkout), false);
  assert.equal(git(root, 'branch', '--list', clean.branch), '');

  const dirty = await createWorktree(root, base);
  await writeFile(path.join(dirty.checkout, 'new.txt'), 'new\n');
  await removeWorktree(dirty);
  assert.equal(await exists(path.join(dirty.checkout, 'new.txt')), true);

  // Committed but not merged: the folder goes and the branch keeps the commit.
  const committed = await createWorktree(root, base);
  await writeFile(path.join(committed.checkout, 'new.txt'), 'new\n');
  git(committed.checkout, 'add', '.');
  git(committed.checkout, 'commit', '--quiet', '-m', 'work');
  await removeWorktree(committed);
  assert.equal(await exists(committed.checkout), false);
  assert.notEqual(git(root, 'branch', '--list', committed.branch), '');
});

test('a checkout goes with the last thread that uses it, and survives a restart', async (context) => {
  const { root, base } = await setup(context);
  const worktree = await createWorktree(root, base);
  const thread = () => ({ send: async () => {}, close: async () => {}, stop: () => {} }) as unknown as AgentThread;
  const sessions = new AgentSessions(thread, () => {});
  const projectId = randomUUID();
  const id = sessions.create('mock', [worktree.checkout], projectId, undefined, undefined, [worktree]);
  const shared = sessions.create('mock', [worktree.checkout], projectId, undefined, undefined, [worktree]);

  const saved = parseStoredThreads(sessions.savedSessions().map((session) => JSON.parse(JSON.stringify(storedThread(session)))));
  const restored = new AgentSessions(thread, () => {});
  restored.restore(saved);
  assert.deepEqual(restored.workspace(id).worktrees, [worktree]);
  assert.deepEqual(restored.snapshot().sessions[0]!.worktree, { branch: worktree.branch });

  await restored.delete(id, () => {});
  assert.equal(await exists(worktree.checkout), true);
  await restored.delete(shared, () => {});
  assert.equal(await exists(worktree.checkout), false);
});

test('a checkout is trusted through the folder it was made from', async () => {
  const trust = new FolderTrust(path.join(tmpdir(), `yokai-trust-${randomUUID()}.json`));
  const worktree = { source: '/repo', checkout: '/checkouts/one', branch: 'yokai/one' };
  trust.standsFor = (folder) => sourceFolder(folder, [worktree]);
  assert.deepEqual(trust.untrusted(['/checkouts/one']), ['/checkouts/one']);
  await trust.trust(['/repo']);
  assert.deepEqual(trust.untrusted(['/checkouts/one']), []);
  await trust.revoke('/repo');
  assert.deepEqual(trust.untrusted(['/checkouts/one']), ['/checkouts/one']);
});

test('packed work arrives uncommitted on a new branch, and nothing of either checkout changes', async (context) => {
  const { folder, root, base } = await setup(context);
  const other = path.join(folder, 'other');
  git(folder, 'clone', '--quiet', root, other);
  // A commit origin lacks, then staged, unstaged, new, deleted and ignored files.
  git(other, 'config', 'user.name', 'Test');
  git(other, 'config', 'user.email', 'test@example.invalid');
  git(other, 'config', 'commit.gpgsign', 'false');
  await writeFile(path.join(other, '.gitignore'), '.env\n');
  await writeFile(path.join(other, 'gone.txt'), 'gone\n');
  git(other, 'add', '.');
  git(other, 'commit', '--quiet', '-m', 'unpushed');
  await writeFile(path.join(other, 'app', 'one.txt'), 'staged\n');
  git(other, 'add', 'app/one.txt');
  await writeFile(path.join(other, 'new.bin'), Buffer.from([0, 1, 255]));
  await writeFile(path.join(other, '.env'), 'SECRET=1\n');
  await rm(path.join(other, 'gone.txt'));
  const before = git(other, 'status', '--porcelain');
  assert.equal(await uncommittedFiles(other), 3);

  const work = await packWork(other, 1024 * 1024);
  assert.equal(git(other, 'status', '--porcelain'), before);
  assert.equal(git(other, 'for-each-ref', 'refs/yokai'), '');

  // The receiving repository's hooks do not run over what arrived.
  await writeFile(path.join(root, '.git', 'hooks', 'post-checkout'), '#!/bin/sh\ntouch hooked\n', { mode: 0o755 });
  const worktree = await unpackWork(root, base, work);
  assert.equal(git(worktree.checkout, 'branch', '--show-current'), worktree.branch);
  assert.equal(git(worktree.checkout, 'log', '-1', '--format=%s'), 'unpushed');
  assert.equal(git(worktree.checkout, 'status', '--porcelain'), 'M app/one.txt\n D gone.txt\n?? new.bin');
  assert.equal(await readFile(path.join(worktree.checkout, 'app', 'one.txt'), 'utf8'), 'staged\n');
  assert.deepEqual(await readFile(path.join(worktree.checkout, 'new.bin')), Buffer.from([0, 1, 255]));
  assert.equal(await exists(path.join(worktree.checkout, '.env')), false);
  assert.equal(await exists(path.join(worktree.checkout, 'hooked')), false);
  assert.equal(git(root, 'status', '--porcelain'), '');

  await assert.rejects(packWork(other, 10), /too large/);
});

test('a moved thread stays to be read and takes no more messages', async () => {
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {});
  const worktree = { source: '/repo', checkout: '/checkout', branch: 'yokai/1' };
  const turns = [{ id: randomUUID(), prompt: 'hello', response: 'hi', status: 'completed' as const }];
  const id = sessions.adopt({ title: 'T', provider: 'codex', projectId: randomUUID(), turns }, [worktree]);
  assert.deepEqual(sessions.movable(id).turns, turns);
  await assert.rejects(sessions.markMoved(id, 'mac-mini', 2), /changed while/);
  await sessions.markMoved(id, 'mac-mini', 1);
  assert.equal(sessions.snapshot().sessions[0]?.movedTo, 'mac-mini');
  assert.throws(() => sessions.send({ sessionId: id, prompt: 'more', scenario: 'reply' }), /new thread/);
  await assert.rejects(sessions.continueFromTranscript({ sessionId: id, prompt: 'more', scenario: 'reply' }, async () => []), /cannot continue/);
  assert.throws(() => sessions.movable(id), /cannot be moved/);
  const [saved] = parseStoredThreads(sessions.savedSessions().map(storedThread));
  assert.equal(saved?.movedTo, 'mac-mini');
});

test('a thread keeps the folders it started with, across a restart', async () => {
  const thread = () => ({ send: async () => {}, close: async () => {}, stop: () => {} }) as unknown as AgentThread;
  const sessions = new AgentSessions(thread, () => {});
  const projectId = randomUUID();
  const started = sessions.create('mock', ['/one', '/two'], projectId);
  // A thread saved before threads kept folders takes the project's when the project is first edited.
  const older = sessions.create('mock', [], projectId);
  assert.equal(sessions.workspace(older).folders, undefined);
  sessions.keepFolders(projectId, ['/before']);
  assert.deepEqual(sessions.workspace(started).folders, ['/one', '/two']);
  assert.deepEqual(sessions.workspace(older).folders, ['/before']);

  const saved = parseStoredThreads(sessions.savedSessions().map((session) => JSON.parse(JSON.stringify(storedThread(session)))));
  const restored = new AgentSessions(thread, () => {});
  restored.restore(saved);
  assert.deepEqual(restored.workspace(started).folders, ['/one', '/two']);
  assert.deepEqual(restored.workspace(older).folders, ['/before']);
});

test('a branch is named for the task, leaving out how it was asked and anything like a key', () => {
  assert.equal(taskName('Please can you add discount codes to the checkout?'), 'discount-codes-checkout');
  assert.equal(taskName('Fix tax rounding'), 'tax-rounding');
  assert.equal(taskName('Don’t cache héllo ../..; rm -rf'), 'dont-cache-héllo-rm');
  assert.equal(taskName('use sk0123456789abcdefghijklmnopqrstuvwxyz'), 'use');
  assert.equal(taskName('fix it'), 'fix-it');
  assert.equal(taskName('?!'), '');
});

test('every repository is copied on one branch named for the task, and other folders stay', async (context) => {
  const { folder, root, base } = await setup(context);
  const second = path.join(folder, 'second');
  const plain = path.join(folder, 'plain');
  await mkdir(plain);
  git(folder, 'clone', '--quiet', root, second);
  const folders = [path.join(root, 'app'), second, plain, path.join(root)];

  const first = await createWorktrees(folders, base, 'Add discount codes');
  assert.deepEqual(first.map(({ source }) => source), [root, second]);
  assert.deepEqual(first.map(({ branch }) => branch), ['yokai/discount-codes', 'yokai/discount-codes']);
  const [app, other, untouched, top] = worktreeRoots(folders, first);
  assert.equal(app, path.join(first[0]!.checkout, 'app'));
  assert.equal(other, first[1]!.checkout);
  assert.equal(untouched, plain);
  assert.equal(top, first[0]!.checkout);
  assert.equal(sourceFolder(other!, first), second);

  // A name one repository already has is passed over in all of them.
  git(second, 'branch', 'yokai/discount-codes-2');
  const next = await createWorktrees(folders, base, 'Add discount codes');
  assert.deepEqual(next.map(({ branch }) => branch), ['yokai/discount-codes-3', 'yokai/discount-codes-3']);

  // One that cannot be copied leaves none behind.
  await mkdir(path.join(second, 'empty'));
  await assert.rejects(createWorktrees([root, path.join(second, 'empty')], base, 'Broken'), /no committed files/);
  assert.equal(git(root, 'branch', '--list', 'yokai/broken'), '');
  assert.equal(git(second, 'branch', '--list', 'yokai/broken'), '');
});

test('a thread saved with one worktree folder still opens in it', () => {
  const id = randomUUID();
  const [saved] = parseStoredThreads([{ id, title: 'T', provider: 'codex', projectId: randomUUID(), turns: [],
    worktree: { branch: 'yokai/1' }, worktreeFolders: { source: '/repo', checkout: '/checkout' } }]);
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {});
  sessions.restore([saved!]);
  assert.deepEqual(sessions.workspace(id).worktrees, [{ source: '/repo', checkout: '/checkout', branch: 'yokai/1' }]);
});

test('a branch starts with the chosen prefix, and dashes stand in where a branch has its folder', async (context) => {
  const { root, base } = await setup(context);
  const start = async (prefix: string, task = 'Discount codes') => (await createWorktrees([root], base, task, undefined, undefined, prefix))[0]!.branch;
  assert.equal(await start('me/work/'), 'me/work/discount-codes');
  assert.equal(await start(''), 'discount-codes');
  git(root, 'branch', 'team');
  assert.equal(await start('team/me/'), 'team-me-discount-codes');
  // The name itself is a folder of other branches.
  git(root, 'branch', 'fix/discount-codes/one');
  assert.match(await start('fix/'), /^fix\/discount-codes-.+$/);
});
