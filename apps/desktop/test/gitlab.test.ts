import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';

type Project = { host: string; path: string; branch?: string };
const gitlab = require(path.resolve('../../extensions/gitlab/dist/gitlab.js')) as {
  parseRemote(url: string): { host: string; path: string } | undefined;
  openProject(folder: string | undefined, signal: AbortSignal): Promise<Project>;
  get(project: Project, endpoint: string, signal: AbortSignal): Promise<unknown>;
};

/** A `glab` that answers from a file and keeps what it was asked. */
const fake = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'log'), JSON.stringify(args) + '\\n');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'state.json'), 'utf8'));
if (state.hang) setInterval(() => {}, 1000);
else if (args[0] === 'auth') process.exit(state.signedOut ? 1 : 0);
else if (args[1] in (state.responses || {})) process.stdout.write(JSON.stringify(state.responses[args[1]]));
else { process.stderr.write('glab: 404 fixture-token'); process.exit(1); }
`;

async function machine(context: TestContext, remote = 'git@gitlab.example.com:group/sub/repo.git') {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-gitlab-')));
  const before = process.env.PATH;
  context.after(async () => { process.env.PATH = before; await rm(root, { recursive: true, force: true }); });
  await writeFile(path.join(root, 'glab'), fake, { mode: 0o700 });
  const set = (state: object) => writeFile(path.join(root, 'state.json'), JSON.stringify(state));
  await set({});
  process.env.PATH = [root, '/usr/bin', '/bin'].join(path.delimiter);
  const folder = path.join(root, 'repo');
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args], { stdio: 'pipe' });
  execFileSync('git', ['init', '-q', '-b', 'token-counts', folder]);
  if (remote) git('remote', 'add', 'origin', remote);
  const log = async () => (await readFile(path.join(root, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as string[]);
  return { root, folder, git, set, log };
}

const signal = () => new AbortController().signal;

test('remotes parse without their credentials', () => {
  assert.deepEqual(gitlab.parseRemote('git@gitlab.com:a/b/c.git'), { host: 'gitlab.com', path: 'a/b/c' });
  assert.deepEqual(gitlab.parseRemote('https://user:pw@git.example.com:8443/a/b'), { host: 'git.example.com:8443', path: 'a/b' });
  assert.deepEqual(gitlab.parseRemote('ssh://git@host.example:22/a/b.git'), { host: 'host.example', path: 'a/b' });
  for (const remote of ['/local/path', 'file:///a/b', '../repo', '-oProxyCommand=x:a/b', 'git@host:only']) {
    assert.equal(gitlab.parseRemote(remote), undefined, remote);
  }
});

test('each setup problem is told apart', async (context) => {
  const { root, folder, git, set } = await machine(context);
  assert.deepEqual(await gitlab.openProject(folder, signal()), { host: 'gitlab.example.com', path: 'group/sub/repo', branch: 'token-counts' });
  await assert.rejects(gitlab.openProject(undefined, signal()), { problem: 'no-project' });
  await assert.rejects(gitlab.openProject(root, signal()), { problem: 'no-project' });
  await set({ signedOut: true });
  await assert.rejects(gitlab.openProject(folder, signal()), { problem: 'signin', host: 'gitlab.example.com' });
  await set({});
  git('remote', 'set-url', 'origin', 'https://github.com/a/b.git');
  await assert.rejects(gitlab.openProject(folder, signal()), { problem: 'not-gitlab' });
  git('remote', 'remove', 'origin');
  await assert.rejects(gitlab.openProject(folder, signal()), { problem: 'not-gitlab' });
  git('remote', 'add', 'origin', 'https://gitlab.com/a/b.git');
  await rm(path.join(root, 'glab'));
  await assert.rejects(gitlab.openProject(folder, signal()), { problem: 'no-tool' });
});

test('calls only read, and a failure carries nothing glab printed', async (context) => {
  const { folder, set, log } = await machine(context);
  await set({ responses: { 'projects/group%2Fsub%2Frepo/merge_requests?state=opened': [1], user: { username: 'you' } } });
  const project = await gitlab.openProject(folder, signal());
  assert.deepEqual(await gitlab.get(project, 'merge_requests?state=opened', signal()), [1]);
  assert.deepEqual(await gitlab.get(project, '/user', signal()), { username: 'you' });
  await assert.rejects(gitlab.get(project, 'merge_requests/9', signal()), (error: Error & { problem?: string }) =>
    error.problem === 'failed' && !JSON.stringify([error.message, error.stack]).includes('fixture-token'));
  for (const args of await log()) {
    assert.deepEqual(args.slice(-2), ['--hostname', 'gitlab.example.com']);
    assert.ok((args[0] === 'api' && args.length === 4) || args.slice(0, 2).join(' ') === 'auth status', args.join(' '));
  }
});

test('a call that hangs is stopped when it is cancelled', { timeout: 10_000 }, async (context) => {
  const { folder, set } = await machine(context);
  const project = await gitlab.openProject(folder, signal());
  await set({ hang: true });
  await assert.rejects(gitlab.get(project, 'merge_requests', AbortSignal.timeout(500)), { problem: 'failed' });
});
