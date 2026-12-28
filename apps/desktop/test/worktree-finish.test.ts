import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { AgentThread } from '../src/agents/adapter';
import { parseStoredThreads, storedThread } from '../src/agents/history';
import { AgentSessions } from '../src/agents/sessions';
import { readWorkspaceChanges } from '../src/projects/workspace-changes';
import { createWorktrees, dropWorktrees, removeWorktree, restoreWorktrees, worktreeState } from '../src/projects/worktree';
import type { Worktree } from '../src/projects/worktree';
import { forkPoint, mergeWorktree, readBase } from '../src/projects/worktree-merge';

const signal = new AbortController().signal;
const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'protocol.file.allow=always', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const exists = (filename: string) => access(filename).then(() => true, () => false);
const idle = async () => false;
const merge = (worktree: Worktree, squash?: string) => mergeWorktree(worktree, squash, idle, signal);
const code = (expected: string, message: RegExp) => (error: { code?: string; message: string }) => error.code === expected && message.test(error.message);

async function repository(root: string) {
  await mkdir(root, { recursive: true });
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'commit.gpgsign', 'false');
  await writeFile(path.join(root, 'one.txt'), 'one\n');
  await writeFile(path.join(root, '.gitignore'), '.env\nbuild/\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'first');
}

async function setup(context: TestContext, task = 'Add tax') {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-finish-')));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, 'project');
  await repository(root);
  const base = path.join(folder, 'worktrees');
  const make = async () => (await createWorktrees([root], base, task))[0]!;
  return { folder, root, base, make };
}

async function commit(folder: string, file: string, text: string, title = file) {
  await writeFile(path.join(folder, file), text);
  git(folder, 'add', '.');
  git(folder, 'commit', '--quiet', '-m', title);
}

test('a worktree that cannot be made leaves no folder or branch, and Git’s reason is shown', async (context) => {
  const { root, base, make } = await setup(context);
  const hook = path.join(root, '.git', 'hooks', 'post-checkout');
  await writeFile(hook, '#!/bin/sh\necho "lfs is not installed" >&2\nexit 1\n', { mode: 0o755 });
  await assert.rejects(make(), code('INTERNAL', /lfs is not installed/));
  assert.equal(git(root, 'branch', '--list', 'yokai/*'), '');
  assert.deepEqual(await readdir(path.join(base, 'project')), []);
  assert.equal(git(root, 'worktree', 'list', '--porcelain').match(/^worktree /gm)?.length, 1);

  // Cancelled while the checkout is being made.
  await writeFile(hook, '#!/bin/sh\nsleep 5\n', { mode: 0o755 });
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 300);
  await assert.rejects(createWorktrees([root], base, 'Add tax', controller.signal), code('CANCELLED', /cancelled/));
  assert.equal(git(root, 'branch', '--list', 'yokai/*'), '');
  assert.deepEqual(await readdir(path.join(base, 'project')), []);
});

test('worktrees started at once each get a branch, also beside a branch called yokai', async (context) => {
  const { root, make } = await setup(context);
  const made = await Promise.all([make(), make(), make()]);
  assert.deepEqual(made.map(({ branch }) => branch).sort(), ['yokai/tax', 'yokai/tax-2', 'yokai/tax-3']);
  await Promise.all(made.map(removeWorktree));
  git(root, 'branch', 'yokai');
  assert.equal((await make()).branch, 'yokai-tax');
});

test('a clean checkout with submodules goes, and one with work in a submodule stays', async (context) => {
  const { folder, root, make } = await setup(context);
  const library = path.join(folder, 'library');
  await repository(library);
  git(root, 'submodule', '--quiet', 'add', library, 'library');
  git(root, 'commit', '--quiet', '-m', 'submodule');
  const clean = await make();
  git(clean.checkout, 'submodule', '--quiet', 'update', '--init');
  await removeWorktree(clean);
  assert.equal(await exists(clean.checkout), false);

  const worked = await make();
  git(worked.checkout, 'submodule', '--quiet', 'update', '--init');
  const inner = path.join(worked.checkout, 'library');
  git(inner, 'config', 'user.name', 'Test');
  git(inner, 'config', 'user.email', 'test@example.invalid');
  // On a branch in the submodule only, with the commit the project names checked out.
  git(inner, 'switch', '--quiet', '--create', 'idea');
  git(inner, 'commit', '--quiet', '--allow-empty', '-m', 'only here');
  git(inner, 'switch', '--quiet', '--detach', 'HEAD~1');
  await removeWorktree(worked);
  assert.equal(await exists(inner), true);
  await assert.rejects(dropWorktrees([worked]), code('INTERNAL', /submodules/));
});

test('commits on no branch keep their checkout', async (context) => {
  const { make } = await setup(context);
  const worktree = await make();
  git(worktree.checkout, 'switch', '--quiet', '--detach');
  await commit(worktree.checkout, 'loose.txt', 'loose\n');
  assert.equal((await worktreeState(worktree)).loose, true);
  await removeWorktree(worktree);
  assert.equal(await exists(path.join(worktree.checkout, 'loose.txt')), true);
  await assert.rejects(dropWorktrees([worktree]), code('INVALID_INPUT', /on no branch/));
});

test('a merge moves main forward to the worktree, and says so', async (context) => {
  const { root, make } = await setup(context);
  const worktree = await make();
  assert.deepEqual(await readBase(worktree, signal), { branch: 'main', ahead: 0, behind: 0 });
  await commit(worktree.checkout, 'tax.txt', 'tax\n');
  await commit(worktree.checkout, 'rate.txt', 'rate\n');
  assert.deepEqual(await readBase(worktree, signal), { branch: 'main', ahead: 2, behind: 0 });
  // Edits elsewhere in the project folder are no obstacle.
  await writeFile(path.join(root, 'one.txt'), 'edited\n');
  assert.deepEqual(await merge(worktree), { outcome: 'done' });
  assert.equal(await readFile(path.join(root, 'tax.txt'), 'utf8'), 'tax\n');
  assert.equal(await readFile(path.join(root, 'one.txt'), 'utf8'), 'edited\n');
  assert.equal(git(root, 'log', '--format=%s', '-3'), 'rate.txt\ntax.txt\nfirst');
  assert.deepEqual(await readBase(worktree, signal), { branch: 'main', ahead: 0, behind: 0, merged: true });
});

test('main that moved on is merged into the worktree first, so a conflict never reaches it', async (context) => {
  const { root, make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'one.txt', 'worktree\n');
  await commit(root, 'one.txt', 'main\n', 'on main');
  const before = git(root, 'rev-parse', 'main');
  assert.deepEqual(await readBase(worktree, signal), { branch: 'main', ahead: 1, behind: 1 });
  assert.equal((await merge(worktree)).outcome, 'conflict');
  assert.equal(git(root, 'rev-parse', 'main'), before);
  assert.equal(git(root, 'status', '--porcelain'), '');
  await assert.rejects(merge(worktree), code('BUSY', /Finish or abort the merge/));

  await writeFile(path.join(worktree.checkout, 'one.txt'), 'both\n');
  git(worktree.checkout, 'commit', '--quiet', '--all', '--no-edit');
  assert.match(git(worktree.checkout, 'log', '-1', '--format=%s'), /^Merge branch 'main' into yokai\/tax$/);
  assert.equal((await merge(worktree)).outcome, 'done');
  assert.equal(await readFile(path.join(root, 'one.txt'), 'utf8'), 'both\n');
});

test('squashing puts one commit on main and lets work go on from it', async (context) => {
  const { root, make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'tax.txt', 'tax\n');
  await commit(worktree.checkout, 'rate.txt', 'rate\n');
  await commit(root, 'other.txt', 'other\n', 'on main');
  assert.deepEqual(await merge(worktree, 'Add tax\n\nWith its rate.'), { outcome: 'done' });
  assert.equal(git(root, 'log', '--format=%s'), 'Add tax\non main\nfirst');
  assert.equal(git(root, 'status', '--porcelain'), '');
  assert.equal(git(worktree.checkout, 'status', '--porcelain'), '');
  assert.equal((await readBase(worktree, signal))?.merged, true);
  await commit(worktree.checkout, 'more.txt', 'more\n');
  assert.deepEqual(await merge(worktree), { outcome: 'done' });
  assert.equal(git(root, 'log', '--format=%s', '-2'), 'more.txt\nAdd tax');
});

test('edits in the way stop a merge and are named', async (context) => {
  const { root, make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'one.txt', 'worktree\n');
  await commit(worktree.checkout, 'new file.txt', 'new\n');
  await writeFile(path.join(root, 'one.txt'), 'mine\n');
  const before = git(root, 'rev-parse', 'main');
  const result = await merge(worktree, 'Squashed');
  assert.equal(result.outcome, 'dirty');
  assert.deepEqual(result.blocked, ['one.txt']);
  assert.equal(git(root, 'rev-parse', 'main'), before);
  assert.equal(await readFile(path.join(root, 'one.txt'), 'utf8'), 'mine\n');
  assert.equal(git(worktree.checkout, 'log', '--format=%s', '-1'), 'new file.txt');
  // The same for a file Git does not know yet.
  git(root, 'restore', 'one.txt');
  await writeFile(path.join(root, 'new file.txt'), 'mine\n');
  assert.deepEqual((await merge(worktree)).blocked, ['new file.txt']);
});

test('main moves without a checkout when the project is on another branch', async (context) => {
  const { root, folder, make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'tax.txt', 'tax\n');
  git(root, 'switch', '--quiet', '--create', 'other');
  assert.deepEqual(await merge(worktree), { outcome: 'done' });
  assert.equal(git(root, 'log', '--format=%s', '-1', 'main'), 'tax.txt');
  assert.equal(git(root, 'branch', '--show-current'), 'other');
  assert.equal(await exists(path.join(root, 'tax.txt')), false);

  await commit(worktree.checkout, 'more.txt', 'more\n');
  git(root, 'worktree', 'add', '--quiet', path.join(folder, 'elsewhere'), 'main');
  await assert.rejects(merge(worktree), code('BUSY', /another worktree, elsewhere/));
});

test('a merge waits for uncommitted files and for an agent in the project folder', async (context) => {
  const { make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'tax.txt', 'tax\n');
  await assert.rejects(mergeWorktree(worktree, undefined, async () => true, signal), code('BUSY', /project folder/));
  await writeFile(path.join(worktree.checkout, 'tax.txt'), 'later\n');
  await assert.rejects(merge(worktree), code('INVALID_INPUT', /Commit or discard/));
});

test('all of a thread’s work is compared with where it left main', async (context) => {
  const { root, make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'one.txt', 'committed\n');
  await commit(root, 'other.txt', 'other\n', 'on main');
  await writeFile(path.join(worktree.checkout, 'new.txt'), 'new\n');
  const since = new Map([[worktree.checkout, (await forkPoint(worktree, signal))!]]);
  const { files } = await readWorkspaceChanges([worktree.checkout], signal, since);
  assert.deepEqual(files.map(({ path: file, status, before, after }) => [path.basename(file), status, before, after]),
    [['new.txt', 'A', undefined, 'new\n'], ['one.txt', 'M', 'one\n', 'committed\n']]);
});

test('what removing a worktree deletes and keeps is known first', async (context) => {
  const { make } = await setup(context);
  const worktree = await make();
  await writeFile(path.join(worktree.checkout, '.env'), 'A=1\n');
  await mkdir(path.join(worktree.checkout, 'build'));
  await writeFile(path.join(worktree.checkout, 'build', 'out'), '');
  await commit(worktree.checkout, 'tax.txt', 'tax\n');
  await writeFile(path.join(worktree.checkout, 'new.txt'), 'new\n');
  assert.deepEqual(await worktreeState(worktree), { branch: worktree.branch, made: true, base: 'main', unmerged: 1, uncommitted: 1,
    ignored: { count: 2, names: ['.env', 'build'] } });
  await assert.rejects(dropWorktrees([worktree]), code('INVALID_INPUT', /uncommitted/));
  assert.equal(await exists(path.join(worktree.checkout, '.env')), true);
});

test('a removed worktree comes back in the same folder, with its commits or from main', async (context) => {
  const { root, make } = await setup(context);
  const worktree = await make();
  await commit(worktree.checkout, 'tax.txt', 'tax\n');
  const kept = await dropWorktrees([worktree]);
  assert.equal(kept.commits, 1);
  assert.equal(await exists(worktree.checkout), false);
  const [back] = await restoreWorktrees(kept.worktrees);
  assert.deepEqual(back, worktree);
  assert.equal(await readFile(path.join(worktree.checkout, 'tax.txt'), 'utf8'), 'tax\n');

  await merge(back!);
  await commit(root, 'other.txt', 'other\n', 'on main');
  const merged = await dropWorktrees([back!]);
  assert.equal(merged.commits, 0);
  assert.equal(git(root, 'branch', '--list', worktree.branch), '');
  const [again] = await restoreWorktrees(merged.worktrees);
  assert.equal(again!.checkout, worktree.checkout);
  assert.equal(again!.removed, undefined);
  assert.equal(git(worktree.checkout, 'branch', '--show-current'), worktree.branch);
  assert.equal(git(worktree.checkout, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'main'));
  assert.equal((await readBase(again!, signal))?.merged, undefined);
});

test('several repositories are removed together or not at all', async (context) => {
  const { folder, root, base } = await setup(context);
  const second = path.join(folder, 'second');
  await repository(second);
  const worktrees = await createWorktrees([root, second], base, 'Both');
  // Git refuses a locked worktree.
  git(second, 'worktree', 'lock', worktrees[1]!.checkout);
  await assert.rejects(dropWorktrees(worktrees), code('INTERNAL', /locked/));
  assert.equal(await exists(worktrees[0]!.checkout), true);
  assert.equal(git(worktrees[0]!.checkout, 'branch', '--show-current'), worktrees[0]!.branch);
});

test('a thread whose worktree was removed stays, takes no messages, and goes on once it is restored', async (context) => {
  const { make } = await setup(context);
  const worktree = await make();
  let closed = 0;
  const thread = () => ({ send: async () => {}, close: async () => { closed++; }, stop: () => {} }) as unknown as AgentThread;
  const external = { codex: thread };
  const sessions = new AgentSessions(thread, () => {}, external);
  const projectId = randomUUID();
  const id = sessions.create('codex', [worktree.checkout], projectId, undefined, undefined, [worktree], [worktree.source]);
  git(worktree.checkout, 'switch', '--quiet', '--create', 'feature');
  sessions.noteBranch(id, 'feature');
  assert.equal(sessions.snapshot().sessions[0]!.worktree?.branch, 'feature');
  await sessions.removeWorktree(id);
  assert.equal(closed, 1);
  assert.deepEqual(sessions.snapshot().sessions[0]!.worktree, { branch: 'feature', removed: { base: 'main', commits: 0 } });
  assert.throws(() => sessions.send({ sessionId: id, prompt: 'more', scenario: 'reply' }), /Restore this thread/);
  await assert.rejects(sessions.removeWorktree(id), /already removed/);

  const restarted = new AgentSessions(thread, () => {}, external);
  restarted.restore(parseStoredThreads(sessions.savedSessions().map((session) => JSON.parse(JSON.stringify(storedThread(session))))));
  assert.equal(restarted.snapshot().sessions[0]!.worktree?.removed?.commits, 0);
  await restarted.restoreWorktree(id, signal);
  const [back] = restarted.snapshot().sessions;
  assert.deepEqual(back!.worktree, { branch: 'feature' });
  assert.equal(back!.historyOnly, undefined);
  assert.equal(git(worktree.checkout, 'branch', '--show-current'), 'feature');
  // The branch the person made is theirs, and the one made for the thread goes.
  await restarted.delete(id, () => {});
  assert.equal(git(worktree.source, 'branch', '--format=%(refname:short)'), 'feature\nmain');
});
