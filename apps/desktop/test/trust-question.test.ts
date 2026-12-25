import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import type { ExtensionManifest } from '@yokai/sdk';
import type { Confirmation } from '@yokai/workbench-contract';
import { extensionQuestion } from '../src/extension/trust-question';
import { folderQuestion } from '../src/projects/folder-question';

async function folderWith(context: TestContext, files: Record<string, unknown>) {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-question-')));
  context.after(() => rm(folder, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await writeFile(path.join(folder, name), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return folder;
}
const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { stdio: 'ignore' });
const titles = ({ groups = [] }: Confirmation) => groups.map(({ label, rows }) => [label, ...rows.map(({ title }) => title)]);
const runs = ({ groups = [] }: Confirmation) => groups.flatMap(({ rows }) => rows.flatMap((row) => row.runs ?? []));

const claudeSettings = { hooks: { SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: './setup.sh' }] }] }, permissions: { allow: ['Bash(git:*)'] } };

test('the chosen agent comes first, and a file is listed for every agent that reads it', async (context) => {
  const folder = await folderWith(context, {
    '.claude/settings.json': claudeSettings,
    '.mcp.json': { mcpServers: { issues: { command: 'npx', args: ['-y', 'issues-mcp'] }, docs: { type: 'http', url: 'https://docs.invalid/mcp' } } },
    '.cursor/hooks.json': { version: 1, hooks: { afterFileEdit: [{ command: '.cursor/format.sh' }] } },
    '.codex/config.toml': '# note\n[mcp_servers.db]\ncommand = "db-mcp"\n',
    '.grok/hooks/guard.json': { hooks: { Stop: [{ hooks: [{ type: 'http', url: 'https://hook.invalid' }] }] } },
  });
  const question = await folderQuestion([folder], { provider: 'claude' });
  assert.deepEqual(titles(question), [
    ['Claude Code can run', '1 hook', '1 allow rule', '2 MCP servers'],
    ['Other agents and Git can run', '1 hook', '1 hook', 'Codex settings'],
  ]);
  assert.deepEqual(runs(question), ['SessionStart: ./setup.sh', 'Bash(git:*)', 'issues: npx -y issues-mcp', 'docs: https://docs.invalid/mcp',
    'afterFileEdit: .cursor/format.sh', 'Stop: https://hook.invalid', '[mcp_servers.db]', 'command = "db-mcp"']);
  assert.equal(question.groups?.[0]?.rows[0]?.open, true);
  assert.equal(question.notice, undefined);
  // Cursor runs Claude Code's hooks as well as its own.
  assert.deepEqual(titles(await folderQuestion([folder], { provider: 'cursor' }))[0], ['Cursor can run', '1 hook', '1 hook']);
});

test('a plain folder says what was looked for, and a broken file is never passed over', async (context) => {
  const plain = await folderQuestion([await folderWith(context, {})], { provider: 'codex' });
  assert.deepEqual(plain.groups, []);
  assert.match(plain.reason ?? '', /^Codex is about to start in this folder\. Yokai found no hooks/);

  const broken = await folderWith(context, { '.mcp.json': '{ broken', '.claude/settings.json': { hooks: ['odd'] }, '.cursor/mcp.json': 'x'.repeat(300_000) });
  const question = await folderQuestion([broken], { provider: 'claude' });
  assert.equal(question.notice, 'Yokai could not read .claude/settings.json, .cursor/mcp.json and .mcp.json, so more than this may run.');
  assert.doesNotMatch(question.reason ?? '', /found no/);
});

test('text that hides or reorders is escaped, and cut text says so', async (context) => {
  const folder = await folderWith(context, { '.mcp.json': { mcpServers: { a: { command: 'safe\u202egnp.sh' }, b: { command: 'x'.repeat(3000) } } } });
  const [first, second] = runs(await folderQuestion([folder], { provider: 'claude' }));
  assert.equal(first, 'a: safe\\u{202e}gnp.sh');
  assert.match(second ?? '', /\(1003 more characters\)$/);
});

test('a commit lists the hooks it runs first, and skips one Git would skip', async (context) => {
  const folder = await folderWith(context, { 'readme.md': '', '.mcp.json': { mcpServers: { a: { command: 'a' } } } });
  git(folder, 'init', '--quiet', '--template=');
  await mkdir(path.join(folder, 'hooks'), { recursive: true });
  for (const [name, content, mode] of [['pre-commit', '#!/bin/sh\npnpm lint\n', 0o755], ['pre-push', '#!/bin/sh\na\nb\n', 0o755], ['commit-msg', 'x', 0o644]] as const) {
    await writeFile(path.join(folder, 'hooks', name), content);
    await chmod(path.join(folder, 'hooks', name), mode);
  }
  git(folder, 'config', 'core.hooksPath', 'hooks');
  const commit = await folderQuestion([folder], { action: { type: 'commit', paths: ['readme.md'], message: 'x' } });
  assert.deepEqual(titles(commit), [['This commit can run', '1 Git hook'], ['Agents and Git can run later', '1 MCP server', '1 Git hook']]);
  assert.deepEqual(runs(commit), ['pre-commit: pnpm lint', 'a: a', 'pre-push: a script of 2 lines']);
  const pushed = await folderQuestion([folder], { action: { type: 'commit', paths: ['readme.md'], message: 'x', push: true } });
  assert.equal(pushed.groups?.[0]?.rows[0]?.title, '2 Git hooks');
  assert.deepEqual(titles(await folderQuestion([folder], { action: { type: 'stash' } }))[0], ['Git can run', '2 Git hooks']);
});

test('Git hooks are found in their default folder and behind Husky’s stubs', async (context) => {
  const plain = await folderWith(context, {});
  git(plain, 'init', '--quiet', '--template=');
  git(plain, 'config', 'core.hooksPath', path.join(plain, '.git/hooks'));
  await mkdir(path.join(plain, '.git/hooks'), { recursive: true });
  await writeFile(path.join(plain, '.git/hooks/post-merge'), 'make', { mode: 0o755 });
  await writeFile(path.join(plain, '.git/hooks/pre-commit.sample'), 'x', { mode: 0o755 });
  assert.deepEqual(runs(await folderQuestion([plain], { provider: 'codex' })), ['post-merge: make']);

  const husky = await folderWith(context, { '.husky/pre-commit': 'pnpm lint-staged\n', '.husky/_/pre-commit': 'stub', '.husky/_/pre-push': 'stub' });
  git(husky, 'init', '--quiet', '--template=');
  git(husky, 'config', 'core.hooksPath', '.husky/_');
  const question = await folderQuestion([husky], { provider: 'codex' });
  assert.deepEqual(runs(question), ['pre-commit: pnpm lint-staged']);
  assert.equal(question.groups?.[0]?.rows[0]?.file, '.husky');
});

test('several folders are listed apart, each with what it holds', async (context) => {
  const one = await folderWith(context, { '.mcp.json': { mcpServers: { a: { command: 'a' } } } });
  const two = await folderWith(context, {});
  const question = await folderQuestion([one, two], { provider: 'grok' }, true);
  assert.equal(question.title, 'Trust these 2 folders?');
  assert.deepEqual(titles(question), [[one, '1 MCP server'], [two]]);
  assert.match(question.reason ?? '', /other folders are already trusted\.$/);
});

test('an extension asked about again shows what is new first', () => {
  const manifest = { sdkVersion: 1, id: 'fixture.one', name: 'One', version: '2.0.0', main: 'a.js', programs: ['glab', 'git'], writes: true,
    contributes: { commands: [], views: [], tools: [] } } as unknown as ExtensionManifest;
  const candidate = { root: '/one', entry: '/one/a.js', manifest, hash: 'b'.repeat(64) };
  const fresh = extensionQuestion(candidate);
  assert.equal(fresh.title, 'Trust One?');
  assert.deepEqual(titles(fresh), [['What it can do', 'Runs as you', 'Runs glab and git', 'Asks your agents to write text']]);
  const contained = { ...candidate, manifest: { ...candidate.manifest, programs: [] } };
  assert.equal(titles(extensionQuestion(contained, undefined, 'darwin'))[0]?.[1], 'Runs in a sandbox');
  assert.equal(titles(extensionQuestion(contained, undefined, 'linux'))[0]?.[1], 'Runs as you');

  const saved = { id: 'fixture.one', root: '/one', hash: 'a'.repeat(64), enabled: true };
  const again = extensionQuestion(candidate, { ...saved, declared: { version: '1.0.0', programs: ['git'], reviews: false, writes: false } });
  assert.equal(again.title, 'Trust One again?');
  assert.deepEqual(again.details, ['/one', 'fixture.one 1.0.0 to 2.0.0']);
  assert.deepEqual(titles(again), [['New since you trusted it', 'Runs glab', 'Asks your agents to write text'], ['Same as before', 'Runs as you', 'Runs git']]);
  // Trusted before Yokai kept what it asked for: nothing is claimed to be new.
  assert.equal(titles(extensionQuestion(candidate, saved))[0]?.[0], 'What it can do');
});
