import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, chmod, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { previewUndo, redo, undo, withUndone } from '../src/agents/undo';
import type { OtherTurn, UndoTurn } from '../src/agents/undo';
import { parseStoredThreads, storedThread } from '../src/agents/history';
import { movedTurns } from '../src/agents/moved-turns';
import { AgentSessions } from '../src/agents/sessions';
import type { AgentThread } from '../src/agents/adapter';
import { FileSnapshots, snapshotLimits } from '../src/projects/file-snapshots';

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const exists = (filename: string) => access(filename).then(() => true, () => false);
const session = randomUUID();

async function setup(context: TestContext, repository = true) {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-undo-')));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, 'project');
  await mkdir(root);
  if (repository) {
    git(root, 'init', '--quiet');
    git(root, 'config', 'user.name', 'Test');
    git(root, 'config', 'user.email', 'test@example.invalid');
    git(root, 'config', 'commit.gpgsign', 'false');
  }
  const snapshots = new FileSnapshots(path.join(folder, 'snapshots'));
  const at = (name: string) => path.join(root, name);
  const write = async (name: string, text: string) => {
    await mkdir(path.dirname(at(name)), { recursive: true });
    await writeFile(at(name), text);
  };
  let clock = 0;
  const turn = async (work: () => Promise<unknown>, reported: string[] = []): Promise<UndoTurn> => {
    const id = randomUUID();
    const startedAt = ++clock;
    assert.equal(await snapshots.before([root], id, new AbortController().signal), true);
    await work();
    await snapshots.after([root], id);
    return { id, startedAt, endedAt: ++clock, reported };
  };
  const preview = async (turns: UndoTurn[], others: OtherTurn[] = []) => (await previewUndo(snapshots, [root], turns, others))
    .map(({ path: name, version, ...file }) => { assert.ok(version); return { name: path.relative(root, name), ...file }; });
  const undoAll = async (turns: UndoTurn[], names?: string[]) => {
    const files = await previewUndo(snapshots, [root], turns, []);
    return undo(snapshots, session, [root], turns, [], files.filter((file) => !names || names.includes(path.relative(root, file.path))));
  };
  const text = (name: string) => readFile(at(name), 'utf8');
  return { folder, root, snapshots, at, write, turn, preview, undoAll, text };
}

for (const repository of [true, false]) {
  test(`a turn is undone and redone in a folder ${repository ? 'with' : 'without'} Git`, async (context) => {
    const { root, snapshots, at, write, turn, preview, undoAll, text } = await setup(context, repository);
    await write('src/tax.ts', 'one\r\ntwo\n');
    await write('old.txt', 'old\n');
    if (repository) {
      git(root, 'add', '.');
      git(root, 'commit', '--quiet', '-m', 'first');
      git(root, 'config', 'core.autocrlf', 'true');
    }
    const state = () => repository ? [git(root, 'status', '--porcelain'), git(root, 'rev-parse', 'HEAD'), git(root, 'stash', 'list')] : [];
    const before = state();
    const made = await turn(async () => {
      await write('src/tax.ts', 'one\r\n2\n3\n');
      await write('new/deep/file.ts', 'new\n');
      await rm(at('old.txt'));
    });
    assert.deepEqual(await preview([made]), [
      { name: 'new/deep/file.ts', effect: 'delete', added: 0, removed: 1 },
      { name: 'old.txt', effect: 'restore', added: 1, removed: 0 },
      { name: 'src/tax.ts', effect: 'restore', added: 1, removed: 2 },
    ]);
    const undone = await undoAll([made]);
    assert.equal(await text('src/tax.ts'), 'one\r\ntwo\n');
    assert.equal(await text('old.txt'), 'old\n');
    assert.equal(await exists(at('new')), false);
    assert.deepEqual(state(), before);
    assert.deepEqual(undone.turns.map(({ id, paths }) => [id, paths.length]), [[made.id, 3]]);

    await redo(snapshots, session, [root], undone);
    assert.equal(await text('src/tax.ts'), 'one\r\n2\n3\n');
    assert.equal(await text('new/deep/file.ts'), 'new\n');
    assert.equal(await exists(at('old.txt')), false);
  });
}

test('going back to an earlier turn undoes the later ones, and says who changed a file since', async (context) => {
  const { write, turn, preview, root } = await setup(context);
  await write('a.ts', 'a\n');
  await write('b.ts', 'b\n');
  await write('c.ts', 'c\n');
  const first = await turn(() => write('a.ts', 'a1\n'));
  const second = await turn(async () => { await write('b.ts', 'b2\n'); await write('c.ts', 'c2\n'); await write('d.ts', 'd2\n'); });
  const theirs = await turn(() => write('c.ts', 'c3\n'));
  await write('b.ts', 'mine\n');
  await write('untouched.ts', 'mine\n');
  const others = [{ ...theirs, thread: 'Speed up search' }];
  assert.deepEqual((await preview([first, second], others)).map(({ name, since }) => [name, since]), [
    ['a.ts', undefined], ['b.ts', {}], ['c.ts', { thread: 'Speed up search' }], ['d.ts', undefined],
  ]);
  assert.deepEqual((await preview([second], others)).map(({ name }) => name), ['b.ts', 'c.ts', 'd.ts']);
  // One whose change was undone already is left out.
  assert.deepEqual((await preview([{ ...second, undone: [path.join(root, 'd.ts')] }], others)).map(({ name }) => name), ['b.ts', 'c.ts']);
});

test('an edit made between two turns is not taken for the agent’s', async (context) => {
  const { write, turn, preview } = await setup(context);
  await write('a.ts', 'a\n');
  const first = await turn(() => write('a.ts', 'a1\n'));
  await write('a.ts', 'a1\nmine\n');
  const second = await turn(() => write('a.ts', 'a2\nmine\n'));
  assert.deepEqual((await preview([first, second])).map(({ since }) => since), [{}]);
  assert.deepEqual((await preview([second])).map(({ since }) => since), [undefined]);
});

test('of two agents at work together, the one that reported a file has changed it', async (context) => {
  const { root, snapshots, write, preview } = await setup(context);
  const signal = new AbortController().signal;
  const [mine, theirs] = [randomUUID(), randomUUID()];
  await snapshots.before([root], mine, signal);
  await snapshots.before([root], theirs, signal);
  await write('mine.ts', '1\n');
  await write('theirs.ts', '1\n');
  await snapshots.after([root], mine);
  await snapshots.after([root], theirs);
  assert.deepEqual((await preview([{ id: mine, startedAt: 1, endedAt: 4, reported: ['mine.ts'] }],
    [{ id: theirs, startedAt: 2, endedAt: 5, reported: ['theirs.ts'], thread: 'Other' }])).map(({ name, since }) => [name, since]),
  [['mine.ts', undefined], ['theirs.ts', { thread: 'Other' }]]);
});

test('only the picked files change, and never one that changed since it was shown', async (context) => {
  const { root, snapshots, write, turn, undoAll, text } = await setup(context);
  await write('a.ts', 'a\n');
  await write('b.ts', 'b\n');
  const made = await turn(async () => { await write('a.ts', 'a1\n'); await write('b.ts', 'b1\n'); });
  const shown = await previewUndo(snapshots, [root], [made], []);
  await write('b.ts', 'typing\n');
  await assert.rejects(undo(snapshots, session, [root], [made], [], shown), /b\.ts changed just now/);
  assert.equal(await text('a.ts'), 'a1\n');
  const undone = await undoAll([made], ['a.ts']);
  assert.equal(await text('a.ts'), 'a\n');
  assert.equal(await text('b.ts'), 'typing\n');
  await write('a.ts', 'after\n');
  await assert.rejects(redo(snapshots, session, [root], undone), /a\.ts changed after the undo/);
  assert.equal(await text('a.ts'), 'after\n');
});

test('when one file cannot be written, none is changed', async (context) => {
  const { at, write, turn, undoAll, text } = await setup(context);
  await write('a.ts', 'a\n');
  await write('locked/b.ts', 'b\n');
  const made = await turn(async () => { await write('a.ts', 'a1\n'); await write('locked/b.ts', 'b1\n'); await write('c.ts', 'c1\n'); });
  await chmod(at('locked'), 0o500);
  await assert.rejects(undoAll([made]), /b\.ts could not be written\. No file was changed\./).finally(() => chmod(at('locked'), 0o700));
  assert.deepEqual([await text('a.ts'), await text('locked/b.ts'), await text('c.ts')], ['a1\n', 'b1\n', 'c1\n']);
});

test('links, modes, folders in place of files, and files behind a link', async (context) => {
  const { folder, at, write, turn, undoAll, text } = await setup(context);
  await write('run.sh', '#!/bin/sh\n');
  await chmod(at('run.sh'), 0o755);
  await symlink('run.sh', at('link'));
  await write('thing', 'a file\n');
  await write('dir/inside.txt', 'inside\n');
  const outside = path.join(folder, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'inside.txt'), 'not yours\n');
  const made = await turn(async () => {
    await chmod(at('run.sh'), 0o644);
    await rm(at('link'));
    await rm(at('thing'));
    await write('thing/now/folder.txt', 'x\n');
    await rm(at('dir'), { recursive: true });
    await symlink(outside, at('dir'));
  });
  await undoAll([made]);
  assert.equal((await lstat(at('run.sh'))).mode & 0o111, 0o111);
  assert.equal((await lstat(at('link'))).isSymbolicLink(), true);
  assert.equal(await text('thing'), 'a file\n');
  assert.equal(await text('dir/inside.txt'), 'inside\n');
  assert.equal((await lstat(at('dir'))).isDirectory(), true);
  assert.equal(await readFile(path.join(outside, 'inside.txt'), 'utf8'), 'not yours\n');
});

test('ignored files and repositories inside are left alone, and a large file is only noted', async (context) => {
  const { root, at, write, turn, preview } = await setup(context);
  await write('.gitignore', 'node_modules\n.env\n');
  await write('node_modules/a/index.js', '1\n');
  await write('.env', 'SECRET=1\n');
  await write('kept.env', '1\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'first');
  await mkdir(at('nested'));
  git(at('nested'), 'init', '--quiet');
  await write('video.bin', '');
  await truncate(at('video.bin'), snapshotLimits.fileBytes + 1);
  // Tracked, though a rule would ignore it.
  await write('forced.env', '1\n');
  await write('.git/info/exclude', 'forced.env\n');
  git(root, 'add', '--force', 'forced.env');
  const made = await turn(async () => {
    await write('node_modules/a/index.js', '2\n');
    await write('.env', 'SECRET=2\n');
    await write('forced.env', '2\n');
    await write('nested/file.txt', '2\n');
    await truncate(at('video.bin'), snapshotLimits.fileBytes + 2);
  });
  assert.deepEqual((await preview([made])).map(({ name, effect }) => [name, effect]), [['forced.env', 'restore'], ['video.bin', 'none']]);
});

test('a project inside a repository follows the rules of the folders above it', async (context) => {
  const { folder, root, write } = await setup(context);
  await write('.gitignore', 'dist\n');
  await write('app/dist/out.js', '1\n');
  await write('app/main.ts', '1\n');
  const snapshots = new FileSnapshots(path.join(folder, 'more'));
  const id = randomUUID();
  const app = path.join(root, 'app');
  await snapshots.before([app], id, new AbortController().signal);
  await write('app/dist/out.js', '2\n');
  await write('app/main.ts', '2\n');
  await write('outside.ts', '2\n');
  await snapshots.after([app], id);
  assert.deepEqual((await previewUndo(snapshots, [app], [{ id, reported: [] }], [])).map((file) => file.path), [path.join(app, 'main.ts')]);
});

test('a turn that changed nothing keeps no copy, and copies go with their threads', async (context) => {
  const { folder, root, snapshots, write, turn } = await setup(context);
  const idle = randomUUID();
  await snapshots.before([root], idle, new AbortController().signal);
  assert.equal(await snapshots.after([root], idle), false);
  const made = await turn(() => write('a.ts', '1\n'));
  const refs = () => snapshots.use([root], async ([store]) => store!.refs());
  assert.deepEqual(await refs(), [`turns/${made.id}/after`, `turns/${made.id}/before`]);
  const none = new Set<string>();
  await snapshots.prune(() => ({ turns: new Set([made.id]), sessions: none }));
  assert.equal((await refs()).length, 2);
  await snapshots.prune(() => ({ turns: none, sessions: none }));
  assert.deepEqual(await readdir(path.join(folder, 'snapshots')), []);
});

test('a copy survives a crash that left its index locked or broken', async (context) => {
  const { folder, root, write, turn, snapshots, preview } = await setup(context);
  await write('a.ts', '1\n');
  await turn(() => write('a.ts', '2\n'));
  const [store] = await readdir(path.join(folder, 'snapshots'));
  await writeFile(path.join(folder, 'snapshots', store!, 'index'), 'broken');
  await writeFile(path.join(folder, 'snapshots', store!, 'index.lock'), '');
  const made = await turn(() => write('a.ts', '3\n'));
  assert.equal((await preview([made])).length, 1);
  assert.equal(await snapshots.before([homedir()], randomUUID(), new AbortController().signal), false);
  await assert.rejects(snapshots.before([root], randomUUID(), AbortSignal.abort()), /abort/i);
});

test('a turn is copied around the agent, and the next message says what was undone', async (context) => {
  const { root, snapshots, write } = await setup(context);
  await write('a.ts', '1\n');
  const prompts: string[] = [];
  const agent = (): AgentThread => ({
    close: async () => {},
    async run({ prompt }) {
      prompts.push(prompt);
      if (prompt === 'edit') await write('a.ts', '2\n');
    },
  });
  const sessions = new AgentSessions(agent, () => {}, { claude: agent }, {}, undefined, undefined, snapshots);
  const id = sessions.create('claude', [root]);
  const settled = async (prompt: string) => {
    sessions.send({ sessionId: id, prompt, scenario: 'reply' });
    while (sessions.runningSessions().length) await new Promise((resolve) => { setTimeout(resolve, 5); });
    return sessions.snapshot().sessions[0]!.turns.at(-1)!;
  };
  const looked = await settled('look');
  while (sessions.snapshot().sessions[0]!.turns.find((turn) => turn.id === looked.id)!.snapshot) await new Promise((resolve) => { setTimeout(resolve, 5); });
  const edited = await settled('edit');
  assert.equal(edited.snapshot, 'saved');

  const filename = path.join(root, 'a.ts');
  const undone = { turnId: edited.id, turns: [{ id: edited.id, paths: [filename] }] };
  sessions.setUndone(id, undone);
  assert.deepEqual(sessions.snapshot().sessions[0]!.turns.at(-1)!.undone, [filename]);
  const saved = parseStoredThreads([JSON.parse(JSON.stringify(storedThread(sessions.savedSessions()[0]!)))])[0]!;
  assert.deepEqual(saved.undone, undone);
  assert.equal(movedTurns(saved.turns).some((turn) => turn.snapshot || turn.undone), false);

  await settled('/compact');
  assert.equal(prompts.at(-1), '/compact');
  const next = await settled('go on');
  assert.equal(prompts.at(-1), withUndone('go on', undone));
  assert.ok(prompts.at(-1)!.includes(JSON.stringify(filename)));
  assert.equal(next.prompt, 'go on');
  assert.equal(sessions.snapshot().sessions[0]!.undone, undefined);
  await settled('more');
  assert.equal(prompts.at(-1), 'more');

  sessions.setUndone(id, { turnId: edited.id, turns: [{ id: edited.id, paths: [path.join(root, 'b.ts')] }] });
  sessions.setUndone(id, undefined);
  assert.deepEqual(sessions.snapshot().sessions[0]!.turns.find((turn) => turn.id === edited.id)!.undone, [filename]);
  await assert.rejects(sessions.whileIdle(id, () => sessions.whileIdle(id, async () => {})), /busy/);
});

test('a turn ends without waiting for the copy after it, and what follows does wait', async (context) => {
  const { root, snapshots, write, text } = await setup(context);
  await write('a.ts', '1\n');
  let edit = '2\n';
  const agent = (): AgentThread => ({ close() {}, async run({ prompt }) { if (prompt === 'edit') await write('a.ts', edit); } });
  // Something else has the folder's store, so the copy has to wait.
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const sessions = new AgentSessions(agent, () => {}, { claude: agent }, {}, undefined, undefined, {
    before: (...args) => snapshots.before(...args), prune: async () => {},
    after: (...args) => { void snapshots.use([root], () => held); return snapshots.after(...args); },
  });
  context.after(() => sessions.stopAll());
  const id = sessions.create('claude', [root]);
  const turns = () => sessions.snapshot().sessions[0]!.turns;
  const until = async (done: () => boolean) => { while (!done()) await new Promise((resolve) => { setTimeout(resolve, 5); }); };
  sessions.send({ sessionId: id, prompt: 'edit', scenario: 'reply' });
  await until(() => turns()[0]!.status === 'completed');
  edit = '3\n';
  sessions.send({ sessionId: id, prompt: 'edit', scenario: 'reply' });
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  assert.equal(await text('a.ts'), '2\n');
  release();
  await until(() => turns()[1]!.status === 'completed');
  const last = { id: turns()[1]!.id, startedAt: 1, endedAt: 2, reported: [] };
  await undo(snapshots, id, [root], [last], [], await previewUndo(snapshots, [root], [last], []));
  assert.equal(await text('a.ts'), '2\n');
});
