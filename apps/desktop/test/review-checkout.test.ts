import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { removeLeftoverReviews, withReviewCheckout } from '../src/projects/review-checkout';

const agentFiles = ['.claude/settings.json', 'packages/a/.claude/settings.json', '.codex/config.toml', '.cursor/hooks.json', '.grok/config.toml',
  '.mcp.json', '.cursorrules', 'AGENTS.md', 'docs/AGENTS.override.md', 'sub/Claude.md', 'CLAUDE.local.md', 'x/agents.md'];

async function repository(context: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-test-repo-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  const put = async (name: string, text: string, mode?: number) => {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), text, { mode });
  };
  for (const name of agentFiles) await put(name, 'run me');
  await put('src/code.ts', 'export const code = 1;\n');
  await put('hooks/post-checkout', `#!/bin/sh\ntouch '${path.join(root, 'ran')}'\n`, 0o755);
  await symlink('/etc/passwd', path.join(root, 'link'));
  git('add', '-A');
  git('commit', '-qm', 'one');
  git('config', 'core.hooksPath', 'hooks');
  return { root, git, commit: git('rev-parse', 'HEAD') };
}

const signal = () => AbortSignal.timeout(20_000);
const missing = (file: string) => access(file).then(() => false, () => true);

test('the copy holds the code, runs nothing, and has no links or agent files', async (context) => {
  const { root, git, commit } = await repository(context);
  await writeFile(path.join(root, 'src/code.ts'), 'changed and not committed\n');
  const before = [git('status', '--porcelain'), git('rev-parse', 'HEAD'), git('worktree', 'list')];
  await withReviewCheckout(root, commit, signal(), async (folder) => {
    assert.equal(await readFile(path.join(folder, 'src/code.ts'), 'utf8'), 'export const code = 1;\n');
    assert.ok((await lstat(path.join(folder, 'link'))).isFile(), 'the link is a plain file');
    for (const name of [...agentFiles, '.git', '.claude', '.codex', '.cursor', '.grok', 'packages/a/.claude']) {
      assert.ok(await missing(path.join(folder, name)), name);
    }
  });
  assert.ok(await missing(path.join(root, 'ran')), 'no hook ran');
  assert.deepEqual([git('status', '--porcelain'), git('rev-parse', 'HEAD'), git('worktree', 'list')], before);
});

test('the copy is removed after success, failure and stopping', async (context) => {
  const { root, commit } = await repository(context);
  let folder = '';
  assert.equal(await withReviewCheckout(root, commit, signal(), async (at) => { folder = at; return 4; }), 4);
  assert.ok(await missing(folder));
  await assert.rejects(withReviewCheckout(root, commit, signal(), async (at) => { folder = at; throw new Error('no'); }), /no/);
  assert.ok(await missing(folder));
  const stop = new AbortController();
  await assert.rejects(withReviewCheckout(root, commit, stop.signal, async (at) => { folder = at; stop.abort(); stop.signal.throwIfAborted(); }));
  assert.ok(await missing(folder));
});

test('names the disk folds to an agent file are removed too', async (context) => {
  const { root, git } = await repository(context);
  const names = ['a/AGENT\u017f.md', 'a/.cur\u017for/hooks.json'];
  for (const name of names) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), 'run me');
  }
  git('add', '-A');
  git('commit', '-qm', 'two');
  await withReviewCheckout(root, git('rev-parse', 'HEAD'), signal(), async (folder) => {
    for (const name of ['a/AGENTS.md', 'a/.cursor/hooks.json', ...names]) assert.ok(await missing(path.join(folder, name)), name);
  });
});

test('no git setting of the repository or the person runs during the checkout', async (context) => {
  const { root, git } = await repository(context);
  const ran = (name: string) => `touch '${path.join(root, name)}'; cat`;
  await writeFile(path.join(root, '.gitattributes'), '*.ts filter=mine\n*.md filter=theirs\n');
  await writeFile(path.join(root, 'note.md'), 'text');
  git('add', '-A');
  git('commit', '-qm', 'two');
  git('config', 'filter.mine.smudge', ran('local-filter'));
  git('config', 'hook.x.command', `touch '${path.join(root, 'config-hook')}'`);
  git('config', 'hook.x.event', 'post-index-change');
  const home = await mkdtemp(path.join(tmpdir(), 'yokai-test-home-'));
  await writeFile(path.join(home, '.gitconfig'), `[filter "theirs"]\n\tsmudge = ${JSON.stringify(ran('global-filter'))}\n`);
  const before = process.env.HOME;
  process.env.HOME = home;
  context.after(async () => { process.env.HOME = before; await rm(home, { recursive: true, force: true }); });
  await withReviewCheckout(root, git('rev-parse', 'HEAD'), signal(), async () => {});
  for (const name of ['local-filter', 'global-filter', 'config-hook', 'ran']) assert.ok(await missing(path.join(root, name)), name);
});

test('only a full commit id is checked out', async (context) => {
  const { root } = await repository(context);
  for (const commit of ['main', 'HEAD', '--all', 'abc123']) {
    await assert.rejects(withReviewCheckout(root, commit, signal(), async () => {}), { code: 'INVALID_INPUT' });
  }
});

test('copies left by an earlier run are removed', async (context) => {
  // It empties the whole temporary folder of reviews, so it gets one that no other test and no open Yokai uses.
  const shared = process.env.TMPDIR;
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-test-tmp-'));
  process.env.TMPDIR = folder;
  context.after(async () => {
    if (shared === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = shared;
    await rm(folder, { recursive: true, force: true });
  });
  const left = await mkdtemp(path.join(tmpdir(), 'yokai-review-'));
  await removeLeftoverReviews();
  assert.equal((await readdir(tmpdir())).includes(path.basename(left)), false);
});
