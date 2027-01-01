import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { flatBlocks, YokaiError } from '@yokai/workbench-contract';
import type { Preferences, ViewBlock } from '@yokai/workbench-contract';
import type { Reviews } from '../src/agents/review-run';
import { createCache } from '../src/git-providers/cache';
import * as draft from '../src/git-providers/draft';
import { gitlab } from '../src/git-providers/gitlab';
import { openProject, parseRemote } from '../src/git-providers/repository';
import { actions, openPane, openRow, rows, tab, text, threads, waiting } from './fixtures/pull-requests';

/** A `glab` that answers from a file and keeps what it was asked. */
const fake = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'log'), JSON.stringify(args) + '\\n');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'state.json'), 'utf8'));
// As glab 1.114.0 does: api takes no port in --hostname, only in GITLAB_HOST.
if (args[0] === 'api' && args.includes('--hostname') && args[args.indexOf('--hostname') + 1].includes(':')) {
  process.stderr.write('Error parsing --hostname: invalid hostname.'); process.exit(1);
} else if (args[0] === 'api' && !args.includes('--hostname') && process.env.GITLAB_HOST !== state.host) process.exit(1);
else if (state.hang) setInterval(() => {}, 1000);
else if (args[0] === 'auth' && state.killed) process.kill(process.pid, 'SIGKILL');
else if (args[0] === 'auth') setTimeout(() => process.exit(state.signedOut ? 1 : 0), state.slowAuth || 0);
else if (args.includes('--method')) setTimeout(() => {
  const answer = (state.responses || {})[args[args.indexOf('--method') + 1] + ' ' + args[1]];
  if (state.dies) process.kill(process.pid, 'SIGKILL');
  else if (answer !== undefined) process.stdout.write(JSON.stringify(answer));
  else { process.stderr.write(state.stderr || 'glab: 400 fixture-token (HTTP 400)'); process.exit(1); }
}, 100);
else if (args[1] in (state.responses || {})) process.stdout.write(JSON.stringify(state.responses[args[1]]));
else { process.stderr.write('glab: 404 fixture-token'); process.exit(1); }
`;

async function machine(context: TestContext, remote = 'git@gitlab.example.com:group/sub/repo.git') {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-gitlab-')));
  const { PATH, HOME } = process.env;
  context.after(async () => { Object.assign(process.env, { PATH, HOME }); await rm(root, { recursive: true, force: true }); });
  await writeFile(path.join(root, 'glab'), fake, { mode: 0o700 });
  // An unknown host is asked about first. The person's own gh must not answer.
  await writeFile(path.join(root, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  process.env.HOME = root;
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
  assert.deepEqual(parseRemote('git@gitlab.com:a/b/c.git'), { host: 'gitlab.com', path: 'a/b/c' });
  assert.deepEqual(parseRemote('https://user:pw@git.example.com:8443/a/b'), { host: 'git.example.com:8443', path: 'a/b' });
  assert.deepEqual(parseRemote('ssh://git@host.example:22/a/b.git'), { host: 'host.example', path: 'a/b' });
  for (const remote of ['/local/path', 'file:///a/b', '../repo', '-oProxyCommand=x:a/b', 'git@host:only']) {
    assert.equal(parseRemote(remote), undefined, remote);
  }
});

test('each setup problem is told apart', async (context) => {
  const { root, folder, git, set } = await machine(context);
  const { provider, ...project } = await openProject(folder, signal());
  assert.equal(provider, gitlab);
  assert.deepEqual(project, { host: 'gitlab.example.com', path: 'group/sub/repo', branch: 'token-counts' });
  await assert.rejects(openProject(undefined, signal()), { problem: 'no-project' });
  await assert.rejects(openProject(root, signal()), { problem: 'no-project' });
  await set({ signedOut: true });
  await assert.rejects(openProject(folder, signal()), { problem: 'signin', at: { provider: gitlab, host: 'gitlab.example.com' } });
  await set({});
  git('remote', 'set-url', 'origin', 'https://bitbucket.org/a/b.git');
  await assert.rejects(openProject(folder, signal()), { problem: 'unsupported' });
  git('remote', 'remove', 'origin');
  await assert.rejects(openProject(folder, signal()), { problem: 'unsupported' });
  git('remote', 'add', 'origin', 'https://gitlab.com/a/b.git');
  await rm(path.join(root, 'glab'));
  await assert.rejects(openProject(folder, signal()), { problem: 'no-tool' });
});

test('a GitLab on its own port is read and written', async (context) => {
  const { folder, set } = await machine(context, 'https://git.example.com:8443/group/repo.git');
  const notes = 'projects/group%2Frepo/merge_requests/1/notes';
  await set({ host: 'git.example.com:8443', responses: { user: { username: 'you' }, [`POST ${notes}`]: { id: 1 } } });
  const project = await openProject(folder, signal());
  assert.equal(await gitlab.me(project, signal()), 'you');
  await gitlab.comment(project, 1, 'hi', signal());
});

test('calls only read, and a failure carries nothing glab printed', async (context) => {
  const { folder, set, log } = await machine(context);
  await set({ responses: answers() });
  const project = await openProject(folder, signal());
  assert.equal((await gitlab.list(project, signal())).requests.length, 2);
  assert.equal(await gitlab.me(project, signal()), 'you');
  await assert.rejects(gitlab.request(project, 9, signal()), (error: Error & { problem?: string }) =>
    error.problem === 'failed' && !JSON.stringify([error.message, error.stack]).includes('fixture-token'));
  for (const args of await log()) {
    assert.deepEqual(args.slice(-2), ['--hostname', 'gitlab.example.com']);
    assert.ok((args[0] === 'api' && args.length === 4) || args.slice(0, 2).join(' ') === 'auth status', args.join(' '));
  }
});

test('a call that hangs is stopped when it is cancelled', { timeout: 10_000 }, async (context) => {
  const { folder, set } = await machine(context);
  const project = await openProject(folder, signal());
  await set({ hang: true });
  await assert.rejects(gitlab.request(project, 1, AbortSignal.timeout(500)), { problem: 'failed' });
});

const at = (iid: number) => `merge_requests/${iid}`;
const api = (endpoint: string) => `projects/group%2Fsub%2Frepo/${endpoint}`;
const list = (page = 1) => api(`merge_requests?state=opened&per_page=100&page=${page}`);

function request(iid: number, author: string, more: object = {}) {
  return { iid, title: `Request ${iid}`, author: { username: author }, state: 'opened', source_branch: `branch-${iid}`, target_branch: 'main',
    created_at: '2026-12-19T10:00:00Z', sha: `sha${iid}`, user_notes_count: 2, web_url: `https://gitlab.example.com/group/sub/repo/-/merge_requests/${iid}`,
    description: 'Keeps the model list.', has_conflicts: false, changes_count: '2', source_project_id: 1, target_project_id: 1, ...more };
}

const note = (index: number, more: object = {}) => ({ notes: [{ body: `Note ${index}`, system: false, author: { username: 'mira' },
  created_at: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(), ...more }] });

function answers(mine = request(19, 'you', { source_branch: 'token-counts' }), one = request(17, 'alex'), more: Record<string, unknown> = {}) {
  return {
    [list()]: [one, mine],
    [api('pipelines?per_page=100')]: [{ id: 5, sha: 'sha17', status: 'failed' }],
    user: { username: 'you' },
    [api(at(17))]: one,
    [api(`${at(17)}/pipelines`)]: [{ id: 5, status: 'failed' }],
    [api('pipelines/5/jobs?per_page=100')]: [{ name: 'test', status: 'failed' }, { name: 'lint', status: 'success' }],
    [api(`${at(17)}/approvals`)]: { approved: false, approvals_left: 1, approved_by: [] },
    [api(`${at(17)}/diffs?per_page=100`)]: [{ new_path: 'src/cache.ts', diff: '@@ -1 +1,2 @@\n-before\n+after\n+more\n' }, { new_path: 'big.lock', diff: '', too_large: true }],
    [api(`${at(17)}/discussions?per_page=100&page=1`)]: [note(1, { position: { new_path: 'src/cache.ts', new_line: 4 } }), note(2, { system: true })],
    ...more,
  };
}

const pane = async (context: TestContext, responses: object = answers(), options?: Parameters<typeof openPane>[1]) => {
  const fixture = await machine(context);
  await fixture.set({ responses });
  return openPane(fixture, options);
};

test('the list puts this branch first and splits the rest by author', async (context) => {
  const { read, press } = await pane(context);
  const blocks = await read();
  assert.deepEqual(rows(blocks, 'branch').map((row) => row.title), ['Request 19']);
  assert.deepEqual(rows(blocks, 'requests').map((row) => row.title), ['Request 17']);
  assert.match(rows(blocks, 'requests')[0]!.meta!, /^!17, alex, /);
  assert.deepEqual(rows(blocks, 'requests')[0]!.facts, [{ text: 'Pipeline failed', state: 'failed' }, { text: '2 comments', icon: 'comment' }]);
  const whose = blocks.find((block) => block.type === 'field');
  assert.deepEqual(whose?.type === 'field' && whose.options?.map((option) => option.suffix), ['1', '1']);
  const yours = await press({ action: 'whose' }, { whose: 'yours' });
  assert.deepEqual(rows(yours, 'requests').map((row) => row.title), ['Request 19']);
});

test('requests that wait for your review come first', async (context) => {
  const asked = request(18, 'mira', { reviewers: [{ username: 'you' }] });
  const { read } = await pane(context, answers(undefined, undefined, { [list()]: [request(17, 'alex'), asked] }));
  assert.deepEqual(rows(await read(), 'requests').map((row) => [row.group, row.id]), [['Waiting for your review', 'r18'], ['Others', 'r17']]);
});

test('your own requests whose checks failed are found, and a folder that cannot be read has none', async (context) => {
  const pipelines = [{ id: 5, sha: 'sha17', status: 'failed' }, { id: 6, sha: 'sha19', status: 'failed' }, { id: 7, sha: 'sha20', status: 'success' }];
  const responses = answers(undefined, undefined, {
    [list()]: [request(17, 'alex'), request(19, 'you'), request(20, 'you')], [api('pipelines?per_page=100')]: pipelines,
  });
  const { failed, folder, root, set } = await pane(context, responses);
  assert.deepEqual(await failed(folder), [{ number: 19, label: '!19', noun: 'merge request', title: 'Request 19', state: 'Pipeline failed' }]);
  assert.deepEqual(await failed(undefined), []);
  assert.deepEqual(await failed(root), []);
  await set({ signedOut: true });
  const signedOut = openPane({ folder });
  assert.deepEqual(await signedOut.failed(folder), []);
  // Signed in since, so the tab does not repeat what failed before it was opened.
  await set({ responses });
  assert.deepEqual(rows(await signedOut.read(), 'requests').map((row) => row.title), ['Request 17']);
});

test('an open request shows its overview, one diff and its comments, and Back returns', async (context) => {
  const { read, press } = await pane(context);
  await read();
  const overview = await press(openRow('requests', 'r17'));
  for (const part of ['"!17"', 'Keeps the model list.', 'branch-17', '2 things left before it can merge', 'Pipeline failed', '"test"', '1 approval needed', 'Needs 1 approval']) {
    assert.ok(text(overview).includes(part), part);
  }
  assert.deepEqual(threads(overview).map((block) => [block.file, block.line, block.comments.map((item) => [item.author, item.text])]),
    [['src/cache.ts', 4, [['mira', 'Note 1']]]]);
  const changes = await press({ action: 'tab' }, { tab: 'changes' });
  assert.deepEqual(rows(changes, 'files').map((row) => [row.title, row.meta, row.lines, Boolean(row.diff)]),
    [['cache.ts', 'src', { added: 2, removed: 1 }, false], ['big.lock', undefined, { added: 0, removed: 0 }, false]]);
  assert.match(rows(changes, 'files')[1]!.facts![0]!.text, /Too large to show/);
  assert.equal(rows(changes, 'files')[1]!.open, undefined);
  const open = await press({ action: 'file', row: { list: 'files', id: 'f0' } }, { tab: 'changes' });
  assert.ok(rows(open, 'files')[0]!.diff?.includes('+after'));
  const closed = await press({ action: 'file', row: { list: 'files', id: 'f0' } }, { tab: 'changes' });
  assert.equal(rows(closed, 'files')[0]!.diff, undefined);
  assert.equal(rows(await press({ action: 'back' }), 'requests').length, 1);
});

test('a comment is shown with the code it is about, and what waits for an answer comes first', async (context) => {
  const on = (index: number, head: string, more: object) => note(index, { resolvable: true, resolved: false, position: { new_path: 'src/cache.ts', new_line: 2, head_sha: head }, ...more });
  const { read, press } = await pane(context, answers(undefined, undefined, { [api(`${at(17)}/discussions?per_page=100&page=1`)]: [
    note(1), on(2, 'sha17', { resolved: true }), on(3, 'older', {}), on(4, 'sha17', {}),
    on(5, 'sha17', { position: { old_path: 'src/cache.ts', new_path: 'src/cache.ts', old_line: 1, head_sha: 'sha17' } })] }));
  await read();
  const overview = await press(openRow('requests', 'r17'));
  const shown = threads(overview);
  assert.deepEqual(shown.map((block) => [block.comments[0]!.text, block.resolved, block.outdated]),
    [['Note 5', false, undefined], ['Note 4', false, undefined], ['Note 3', false, true], ['Note 1', undefined, undefined], ['Note 2', true, undefined]]);
  assert.match(shown[1]!.diff!, /\+more\n$/);
  assert.match(shown[0]!.diff!, /-before\n$/);
  assert.equal(shown[2]!.diff, undefined);
  assert.deepEqual(rows(overview, 'left').find((row) => row.id === 'threads')?.actions, [{ id: 'threads', label: 'Show', jump: 'comments' }]);
  assert.ok(flatBlocks(overview).some((block) => block.type === 'text' && block.id === 'comments'));
});

test('long text and many files still draw, and say what is left out', async (context) => {
  const long = request(17, 'alex', { title: 'T'.repeat(255), description: 'é'.repeat(50_000) });
  const { read, press } = await pane(context, answers(undefined, long, {
    [api(`${at(17)}/diffs?per_page=100`)]: Array.from({ length: 100 }, (_, index) => ({ new_path: `src/${'x'.repeat(200)}${index}.ts`, diff: '@@ -1 +1 @@\n-a\n+b\n' })),
    [api(`${at(17)}/discussions?per_page=100&page=1`)]: Array.from({ length: 80 }, (_, index) => note(index, { body: 'ü'.repeat(5000) })),
  }));
  await read();
  const overview = await press(openRow('requests', 'r17'));
  assert.ok(text(overview).includes('T'.repeat(255)) && text(overview).includes('The rest is on GitLab.'));
  assert.ok(text(await press({ action: 'tab' }, { tab: 'changes' })).includes('Only the first 100 files are shown.'));
  const shown = threads(overview).length;
  assert.ok(shown >= 10 && shown <= 30, String(shown));
  assert.ok(text(overview).includes(`Only the newest ${shown} are shown.`));
});

test('a request merged since the list shows Merged', async (context) => {
  const { read, press, set } = await pane(context);
  await read();
  await set({ responses: answers(undefined, request(17, 'alex'), { [api(at(17))]: request(17, 'alex', { state: 'merged' }) }) });
  assert.ok(text(await press(openRow('requests', 'r17'))).includes('"Merged"'));
});

test('each setup problem has its screen, and each project keeps its own place', async (context) => {
  const { read, press, refresh, set, folder, root } = await pane(context);
  assert.ok(text(await read('')).includes('Open a project'));
  await read();
  await press(openRow('requests', 'r17'));
  const other = path.join(root, 'other');
  execFileSync('git', ['init', '-q', other]);
  assert.ok(text(await read(other)).includes('No GitHub or GitLab remote'));
  assert.ok(text(await read(folder)).includes('"!17"'));
  await set({ signedOut: true });
  const old = text(await refresh());
  assert.ok(old.includes('"!17"') && old.includes('Could not update') && old.includes('You are signed out'), 'what is known stays');
  // A tab that starts signed out has nothing to show.
  const fresh = await pane(context);
  await fresh.set({ signedOut: true });
  const signin = text(await fresh.read());
  assert.ok(signin.includes('Sign in to GitLab') && signin.includes('glab auth login --hostname gitlab.example.com'));
  await fresh.set({ responses: {} });
  assert.ok(text(await fresh.refresh()).includes('Requests could not be loaded'));
  await rm(path.join(fresh.root, 'glab'));
  await rm(path.join(root, 'glab'));
  assert.ok(text(await fresh.refresh()).includes('The glab tool is not installed'));
});

test('a sign-in check that is killed is a failed load, not a sign-in', async (context) => {
  const { folder, set } = await machine(context);
  await set({ killed: true });
  await assert.rejects(openProject(folder, signal()), { problem: 'failed' });
});

test('a list with large descriptions and long titles still loads', async (context) => {
  const many = Array.from({ length: 100 }, (_, index) => request(index + 100, 'alex', { title: '\u6f22'.repeat(255), description: 'd'.repeat(30_000) }));
  const { read } = await pane(context, answers(undefined, undefined, { [list()]: many, [list(2)]: [] }));
  const shown = rows(await read(), 'requests');
  assert.equal(shown[0]!.title, '\u6f22'.repeat(255));
  assert.ok(shown.length > 50);
});

test('this branch is found past the newest 200', async (context) => {
  const page = (from: number) => Array.from({ length: 100 }, (_, index) => request(from + index, 'alex'));
  const { read } = await pane(context, answers(undefined, undefined, { [list()]: page(1000), [list(2)]: page(2000),
    [api('merge_requests?state=opened&source_branch=token-counts&per_page=100')]: [request(19, 'you', { source_branch: 'token-counts' })] }));
  assert.deepEqual(rows(await read(), 'branch').map((row) => row.id), ['r19']);
});

test('a large diff among many long paths still draws', async (context) => {
  const files = Array.from({ length: 100 }, (_, index) => ({ new_path: `src/${'p'.repeat(200)}${index}.ts`,
    diff: index ? '@@ -1 +1 @@\n-a\n+b\n' : `@@ -1 +1 @@\n+${'x'.repeat(58_000)}\n` }));
  const { read, press } = await pane(context, answers(undefined, undefined, { [api(`${at(17)}/diffs?per_page=100`)]: files }));
  await read();
  await press(openRow('requests', 'r17'));
  await press({ action: 'tab' }, { tab: 'changes' });
  const open = await press({ action: 'file', row: { list: 'files', id: 'f0' } }, { tab: 'changes' });
  assert.equal(rows(open, 'files').length, 100);
  assert.ok(rows(open, 'files')[0]!.diff !== undefined || /Too large/.test(rows(open, 'files')[0]!.facts![0]!.text));
});

test('the newest comments are read past three pages, and a cut one says so', async (context) => {
  const full = (from: number) => Array.from({ length: 100 }, (_, index) => note(from + index, { system: true }));
  const pages = [full(0), full(100), full(200), [note(900, { body: 'y'.repeat(5000) })]];
  const { read, press } = await pane(context, answers(undefined, undefined, Object.fromEntries(
    pages.map((page, index) => [api(`${at(17)}/discussions?per_page=100&page=${index + 1}`), page]))));
  await read();
  const comments = threads(await press(openRow('requests', 'r17'))).flatMap((block) => block.comments);
  assert.equal(comments.length, 1);
  assert.match(comments[0]!.text, /^y+\n\nThe rest is on GitLab\.$/);
});

test('GitLab text is marked as markdown, and the screens carry icons', async (context) => {
  const { read, press } = await pane(context);
  const blocks = await read();
  const project = blocks[0]!;
  assert.ok(project.type === 'heading' && project.icon === 'folder' && project.refresh?.id === 'refresh' && project.refresh.at);
  assert.equal(rows(blocks, 'requests')[0]!.icon, 'branch');
  assert.deepEqual(rows(blocks, 'requests')[0]!.open?.page,
    { title: '!17', back: 'back', link: 'https://gitlab.example.com/group/sub/repo/-/merge_requests/17' });
  await press({ action: 'refresh' });
  const overview = await press(openRow('requests', 'r17'));
  assert.ok(flatBlocks(overview).some((block) => block.type === 'text' && block.markdown && block.text === 'Keeps the model list.'));
  assert.deepEqual(rows(overview, 'left').map((row) => row.icon), ['checks', 'user']);
  const tabs = overview.find((block) => block.type === 'field');
  assert.deepEqual(tabs?.type === 'field' && tabs.options?.map((option) => option.bones), ['text', 'list']);
  assert.ok(threads(overview).every((block) => block.comments.every((comment) => comment.markdown)));
});

test('a cut comment closes its code fence before saying so', async (context) => {
  const { read, press } = await pane(context, answers(undefined, undefined, {
    [api(`${at(17)}/discussions?per_page=100&page=1`)]: [note(1, { body: '```\n' + 'z'.repeat(5000) })],
  }));
  await read();
  assert.match(threads(await press(openRow('requests', 'r17')))[0]!.comments[0]!.text, /z\n```\n\nThe rest is on GitLab\.$/);
});

const patch = '@@ -1,2 +1,3 @@\n const a = 1;\n+const b = 2;\n const c = 3;\n';

/** The request's head lives in a bare repository that a stand-in for ssh serves. */
async function reviewing(context: TestContext) {
  let finish: (answer: Awaited<ReturnType<Reviews['review']>> | Error) => void = () => {};
  const asked: { commit: string; agent: string; model?: string; instructions: string; changed: string[] }[] = [];
  let stopped = false;
  const reviews: Reviews = {
    list: async () => [{ id: 'codex', label: 'Codex', models: [{ id: 'small', label: 'Small' }, { id: 'large', label: 'Large' }], model: 'large' }, { id: 'grok', label: 'Grok' }],
    close: async () => {},
    write: async () => assert.fail('Unexpected text request'),
    review: (input, signal) => new Promise((resolve, reject) => {
      asked.push(input);
      signal.addEventListener('abort', () => { stopped = true; reject(new Error('stopped')); });
      finish = (answer) => answer instanceof Error ? reject(answer) : resolve(answer);
    }),
  };
  let changes = 0;
  const one = request(17, 'alex');
  const fixture = await pane(context, answers(undefined, one, { [api(`${at(17)}/diffs?per_page=100`)]: [{ new_path: 'src/cache.ts', diff: patch }] }),
    { agents: reviews, changed: () => { changes++; } });
  const { folder, root, git, set } = fixture;
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'one', '--allow-empty');
  const commit = execFileSync('git', ['-C', folder, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const bare = path.join(root, 'remote.git');
  execFileSync('git', ['clone', '-q', '--bare', folder, bare]);
  execFileSync('git', ['-C', bare, 'update-ref', 'refs/merge-requests/17/head', commit]);
  const ssh = path.join(root, 'ssh');
  await writeFile(ssh, `#!/bin/sh\nexec git-upload-pack '${bare}'\n`, { mode: 0o700 });
  git('config', 'core.sshCommand', ssh);
  git('config', 'ssh.variant', 'simple');
  const respond = (more: object = {}, diffs: object[] = [{ new_path: 'src/cache.ts', diff: patch }]) => set({
    responses: answers(undefined, { ...one, sha: commit, ...more }, { [api(`${at(17)}/diffs?per_page=100`)]: diffs }) });
  await respond();
  await fixture.read();
  await fixture.press(openRow('requests', 'r17'));
  const open = () => fixture.press({ action: 'tab' }, { tab: 'changes' });
  const start = async (model = 'large') => {
    await fixture.press({ action: 'ask' }, { tab: 'changes' });
    return fixture.answer('review', { agent: 'codex', model });
  };
  /** Waits for the background run to reach a screen that has the words. */
  const until = async (words: string) => {
    for (let attempt = 0; attempt < 1200; attempt++) {
      const blocks = await fixture.read();
      if (text(blocks).includes(words)) return blocks;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Never showed ${words}: ${text(await fixture.read())}`);
  };
  const started = async (count: number) => {
    for (let attempt = 0; attempt < 1200 && asked.length < count; attempt++) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(asked.length, count);
  };
  return { ...fixture, bare, commit, asked, open, start, until, started, respond, finish: (answer: Parameters<typeof finish>[0]) => finish(answer),
    stopped: () => stopped, changes: () => changes };
}

const found = { findings: [
  { level: 'high' as const, file: 'src/cache.ts', line: 2, title: 'b is unused', comment: 'Remove b.' },
  { level: 'low' as const, file: 'other.ts', title: 'Second', comment: 'Note.' },
], readCheckout: true };

const notes = (blocks: ViewBlock[]) => flatBlocks(blocks).flatMap((block) => block.type === 'list' ? block.rows.flatMap((row) => row.notes ?? []) : []);

test('a review runs in the background and its ticked findings go to the thread', async (context) => {
  const at17 = await reviewing(context);
  await at17.open();
  const asking = async (from: Promise<unknown>) => { await from; return at17.result().dialog!; };
  const dialog = await asking(at17.press({ action: 'ask' }, { tab: 'changes' }));
  assert.deepEqual(values(dialog.blocks), { agent: 'codex', model: 'large' });
  // Another agent has models of its own, or none that it names.
  assert.deepEqual(values((await asking(at17.answer('agent', { agent: 'grok', model: 'large' }))).blocks), { agent: 'grok' });
  await at17.answer('agent', { agent: 'codex' });
  const running = await at17.answer('review', { agent: 'codex', model: 'small' });
  assert.ok(text(running).includes('"Reviewing"') && text(running).includes('Codex, Small') && text(running).includes('Nothing from this branch is run.'));
  await at17.started(1);
  assert.equal(at17.asked[0]!.commit, at17.commit);
  assert.equal(at17.asked[0]!.model, 'small');
  assert.deepEqual(at17.asked[0]!.changed, ['src/cache.ts']);
  assert.match(at17.asked[0]!.instructions, /!17: Request 17[\s\S]*const b = 2/);
  at17.finish(found);
  const done = await at17.until('b is unused');
  assert.deepEqual(notes(done).map((note) => [note.title, note.facts?.map((fact) => fact.text), note.text, note.selected]), [
    ['b is unused', ['High', 'Line 2'], 'Remove b.', true], ['Second', ['Low'], 'Note.', true]]);
  assert.equal(rows(done, 'files')[0]!.notes!.length, 1);
  assert.deepEqual(rows(done, 'elsewhere').map((row) => row.title), ['other.ts']);
  assert.ok(notes(done)[0]!.diff?.includes('+const b = 2;'));
  assert.ok(at17.changes() > 0);

  const editing = await at17.press({ action: 'edit', row: { list: 'files', id: 'n0' } }, { tab: 'changes' }, undefined, { files: ['n0'], elsewhere: [] });
  assert.deepEqual(notes(editing)[0]!.field, { id: 'comment', label: 'Comment', value: 'Remove b.' });
  const saved = await at17.press({ action: 'done', row: { list: 'files', id: 'n0' } }, { tab: 'changes', comment: 'Delete b.' });
  assert.deepEqual(notes(saved).map((row) => [row.text, row.selected]), [['Delete b.', true], ['Note.', false]]);
  await at17.press({ action: 'send' }, { tab: 'changes' }, undefined, { files: ['n0'], elsewhere: [] });
  assert.match(at17.result().draft!, /!17[\s\S]*src\/cache\.ts:2[\s\S]*Delete b\./);
  assert.ok(!at17.result().draft!.includes('Second'));
  await at17.press({ action: 'send' }, { tab: 'changes' }, undefined, { files: [], elsewhere: [] });
  assert.equal(at17.result().draft, undefined);
  assert.match(at17.result().message!, /at least one/);

  await at17.respond({ sha: 'b'.repeat(40) });
  // The changes being read stay until the new ones are asked for.
  const reading = await at17.refresh();
  assert.ok(text(reading).includes('You are reading the changes as they were.'));
  assert.ok(!reading.some((block) => block.type === 'footer'));
  const next = await at17.press({ action: 'show' });
  assert.ok(text(next).includes('New commits since this review'));
  assert.ok(actions(next).some((item) => item.label === 'Review again'));
});

test('a review can be stopped, can fail, find nothing, or read only the changed files', async (context) => {
  const at17 = await reviewing(context);
  await at17.open();
  await at17.start();
  await at17.started(1);
  assert.ok(!text(await at17.press({ action: 'stop' })).includes('"Reviewing"'));
  assert.ok(at17.stopped());

  await at17.start();
  await at17.started(2);
  at17.finish(new YokaiError('INTERNAL', 'usage limit reached'));
  assert.ok(text(await at17.until('The review failed')).includes('usage limit reached'));

  await at17.start();
  await at17.started(3);
  at17.finish({ findings: [], readCheckout: false });
  const clean = text(await at17.until('No findings'));
  assert.ok(clean.includes('only the changed files'));

  await at17.respond({ sha: 'c'.repeat(40) });
  await at17.start();
  const failed = text(await at17.until('The review failed'));
  assert.ok(failed.includes('changed while it was fetched') && failed.includes('No findings'), 'the last answer stays');
});

test('files that are not sent are named to the agent and counted on the screen', async (context) => {
  const at17 = await reviewing(context);
  await at17.respond({}, [{ new_path: 'huge.ts', diff: `@@ -0,0 +1 @@\n+${'x'.repeat(80_000)}\n` }, { new_path: 'src/cache.ts', diff: patch },
    { new_path: 'gen.lock', diff: '', too_large: true }]);
  await at17.open();
  await at17.start();
  await at17.started(1);
  assert.match(at17.asked[0]!.instructions, /const b = 2/);
  assert.match(at17.asked[0]!.instructions, /not shown[\s\S]*huge\.ts[\s\S]*gen\.lock/);
  at17.finish({ findings: [], readCheckout: true });
  assert.ok(text(await at17.until('No findings')).includes('2 files were left out of this review.'));
});

test('many long findings still draw, and only whole ones that fit go to the thread', async (context) => {
  const at17 = await reviewing(context);
  await at17.open();
  await at17.start();
  await at17.started(1);
  at17.finish({ readCheckout: true, findings: Array.from({ length: 30 }, (_, index) =>
    ({ level: 'high' as const, file: 'src/cache.ts', line: 2, title: `Finding ${index}`, comment: `${'é'.repeat(1990)} end${index}` })) });
  const done = await at17.until('Finding 0');
  await at17.press({ action: 'send' }, { tab: 'changes' }, undefined, { files: notes(done).map((note) => note.id) });
  const { draft, message } = at17.result();
  assert.ok(draft && draft.length <= 7_000, String(draft?.length));
  assert.match(draft, /end2$/);
  assert.match(message!, /did not fit/);
});

test('a fetch that fails says why', async (context) => {
  const at17 = await reviewing(context);
  await at17.open();
  const failure = async () => {
    await at17.start();
    return text(await at17.until('The review failed'));
  };
  execFileSync('git', ['-C', at17.bare, 'update-ref', '-d', 'refs/merge-requests/17/head']);
  assert.match(await failure(), /no longer keeps this change/);
  at17.git('config', 'core.sshCommand', "echo 'git@host: Permission denied (publickey).' >&2; exit 255;");
  await at17.open();
  await at17.start();
  assert.match(text(await at17.until('could not sign in')), /could not sign in/);
});

const writes = async (log: () => Promise<string[][]>) => (await log()).filter((args) => args.includes('--method'));
const approvals = (more: object = {}) => ({ [api(`${at(17)}/approvals`)]: { approved: false, approvals_left: 1, approved_by: [], user_has_approved: false, ...more } });
const field = (blocks: ViewBlock[]) => flatBlocks(blocks).flatMap((block) => block.type === 'field' && block.kind === 'textarea' ? [block.id] : [])[0];

test('a comment shows at once, and a refused one is kept to try again', async (context) => {
  const { read, press, tap, set, log } = await pane(context);
  await read();
  assert.equal(field(await press(openRow('requests', 'r17'))), 'note0');
  const posting = await tap({ action: 'post' }, { note0: '@x=1\nsecond' });
  assert.deepEqual(threads(posting).at(-1)!.comments.map((item) => [item.author, item.text, item.sending]), [['you', '@x=1\nsecond', true]]);
  assert.equal(field(posting), 'note1');
  assert.ok(text(await read()).includes('GitLab refused the comment.'));
  await set({ responses: { ...answers(), [`POST ${api(`${at(17)}/notes`)}`]: { id: 1 }, [`${api(`${at(17)}/discussions?per_page=100&page=1`)}`]: [note(9)] } });
  const posted = await press({ action: 'repost' });
  // GitLab's own list takes its place.
  assert.deepEqual(threads(posted).map((block) => block.comments[0]!.text), ['Note 9']);
  assert.deepEqual((await writes(log)).at(-1), ['api', api(`${at(17)}/notes`), '--method', 'POST', '-f', 'body=@x=1\nsecond', '--hostname', 'gitlab.example.com']);
});

test('nothing is fetched or pushed in a folder the person does not trust', async (context) => {
  const fixture = await machine(context);
  await fixture.set({ responses: answers(undefined, undefined, { [list()]: [request(17, 'alex')], ...created }) });
  const { read, press, asked, log } = openPane(fixture, { trusts: false });
  await read();
  await assert.rejects(press({ action: 'create' }), { code: 'FORBIDDEN' });
  assert.deepEqual(asked.trusted, ['push']);
  assert.equal((await writes(log)).length, 0);
});

test('approval names the commit shown, and can be revoked', async (context) => {
  const merged = request(20, 'alex', { state: 'merged' });
  const all = answers(undefined, undefined, { ...approvals(), [api(at(19))]: request(19, 'you'), [api(at(20))]: merged });
  const { read, press, refresh, set, log, asked } = await pane(context, all);
  await read();
  const shown = await press(openRow('requests', 'r17'));
  const approve = actions(shown).find((item) => item.id === 'approve')!;
  assert.equal(approve.args, 'sha17');
  assert.equal(approve.confirm?.button, 'Approve');
  await set({ responses: { ...all, ...approvals({ user_has_approved: true }), [`POST ${api(`${at(17)}/approve`)}`]: {}, [`POST ${api(`${at(17)}/unapprove`)}`]: {} } });
  const approved = await press({ action: 'approve' });
  assert.deepEqual(asked.confirmed, ['Approve !17?']);
  assert.ok((await writes(log)).at(-1)!.includes('sha=sha17'));
  assert.equal(actions(approved).find((item) => item.id === 'unapprove')!.label, 'Revoke approval');
  await press({ action: 'unapprove' });
  assert.equal((await writes(log)).at(-1)![1], api(`${at(17)}/unapprove`));
  // A request that is yours, or already merged, has neither.
  const mine = request(19, 'you', { source_branch: 'token-counts' });
  await set({ responses: { ...all, [list()]: [mine, merged], [api(at(19))]: mine } });
  await refresh();
  for (const [from, id] of [['branch', 'r19'], ['requests', 'r20']] as const) {
    await press({ action: 'back' });
    const blocks = await press(openRow(from, id));
    assert.deepEqual(actions(blocks).filter((item) => /approve/.test(item.id)), [], id);
  }
});

test('an outdated or unanswered write says so', async (context) => {
  const all = answers(undefined, undefined, approvals());
  const { read, press, set } = await pane(context, all);
  await read();
  await press(openRow('requests', 'r17'));
  await set({ responses: all, stderr: 'glab: 409 Conflict (HTTP 409)' });
  assert.ok(text(await press({ action: 'approve' })).includes('New commits arrived. Read them, then approve again.'));
  await set({ responses: all, dies: true });
  assert.ok(text(await press({ action: 'approve' })).includes('GitLab did not answer. It may have gone through, so check before trying again.'));
});

test('a second press while a write runs does nothing', async (context) => {
  const all = answers(undefined, undefined, { [`POST ${api(`${at(17)}/notes`)}`]: { id: 1 } });
  const { read, press, log } = await pane(context, all);
  await read();
  await press(openRow('requests', 'r17'));
  await Promise.all([press({ action: 'post' }, { note0: 'once' }), press({ action: 'post' }, { note0: 'once' })]);
  assert.equal((await writes(log)).length, 1);
});

const created = { [api('').slice(0, -1)]: { default_branch: 'main' }, [`POST ${api('merge_requests')}`]: { iid: 20 },
  [api(at(20))]: request(20, 'you', { source_branch: 'token-counts' }) };

/** `token-counts` is one commit ahead of `main`, on a remote served by a stand-in for ssh. */
async function branching(context: TestContext, more: object = {}, reviews?: Reviews, preferences?: Partial<Preferences>) {
  const responses = answers(undefined, undefined, { [list()]: [request(17, 'alex')], ...created, ...more });
  const fixture = await pane(context, responses, { agents: reviews, preferences });
  const { folder, root, git, set } = fixture;
  const commit = (message: string) => git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', message);
  const bare = path.join(root, 'remote.git');
  commit('Base');
  execFileSync('git', ['clone', '-q', '--bare', folder, bare]);
  execFileSync('git', ['-C', bare, 'branch', '-m', 'token-counts', 'main']);
  const ssh = path.join(root, 'ssh');
  await writeFile(ssh, `#!/bin/sh\ncase "$*" in *receive-pack*) exec git-receive-pack '${bare}';; *) exec git-upload-pack '${bare}';; esac\n`, { mode: 0o700 });
  git('config', 'core.sshCommand', ssh);
  git('config', 'ssh.variant', 'simple');
  git('fetch', '-q', 'origin');
  commit('Count tokens\n\nFor local models.');
  const head = execFileSync('git', ['-C', folder, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const pushed = () => execFileSync('git', ['-C', bare, 'for-each-ref', '--format=%(objectname)', 'refs/heads/token-counts'], { encoding: 'utf8' }).trim();
  const until = async (words: string) => {
    for (let attempt = 0; attempt < 1200; attempt++) {
      const blocks = await fixture.read();
      if (text(blocks).includes(words)) return blocks;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Never showed ${words}: ${text(await fixture.read())}`);
  };
  const form = async () => {
    await fixture.read();
    await fixture.press({ action: 'create' });
    return until('Push and create');
  };
  return { ...fixture, bare, head, pushed, until, form, commit, responses, respond: (next: object) => set({ responses: { ...responses, ...next } }) };
}

const typed = { target: 'main', title: 'T', description: 'D' };
const values = (blocks: ViewBlock[]) => Object.fromEntries(flatBlocks(blocks).flatMap((block) => block.type === 'field' ? [[block.id, block.value]] : []));

test('a branch without a request offers to create one', async (context) => {
  const { read, refresh, set, responses, git } = await branching(context);
  assert.ok(text(await read()).includes('1 commit ahead of main'));
  assert.ok(actions(await read()).some((item) => item.id === 'create' && item.label === 'Create merge request'));
  await set({ responses: { ...responses, [api('').slice(0, -1)]: { default_branch: 'token-counts' } } });
  assert.ok(!actions(await refresh()).some((item) => item.id === 'create'), 'the default branch');
  await set({ responses: { ...responses, [list()]: [request(19, 'you', { source_branch: 'token-counts' })] } });
  assert.ok(!actions(await refresh()).some((item) => item.id === 'create'), 'it has one');
  git('checkout', '-q', '--detach');
  await set({ responses });
  assert.ok(!actions(await refresh()).some((item) => item.id === 'create'), 'no branch');
});

test('push and create pushes the form’s branch and opens the new request', async (context) => {
  const { form, press, until, pushed, head, log, git } = await branching(context);
  const blocks = await form();
  assert.deepEqual(values(blocks), { target: 'main', title: 'Count tokens', description: 'For local models.', draft: false });
  assert.match(text(blocks), /Pushes 1 commit first/);
  // A checkout made after the form opened does not change what is pushed.
  git('checkout', '-q', '-b', 'other');
  await press({ action: 'submit' }, { ...typed, draft: true as never });
  assert.match(text(await until('Created !20')), /Reviewers can see it now/);
  assert.equal(pushed(), head);
  const sent = (await writes(log)).at(-1)!;
  for (const value of ['source_branch=token-counts', 'target_branch=main', 'title=Draft: T', 'description=D']) assert.ok(sent.includes(value), value);
});

test('a refused push or request keeps the text', async (context) => {
  const { form, press, until, bare, log, respond } = await branching(context);
  const hook = path.join(bare, 'hooks', 'pre-receive');
  await writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  await form();
  await press({ action: 'submit' }, typed);
  assert.deepEqual(values(await until('git push was refused. Your text is kept.')), { ...typed, draft: false });
  assert.equal((await writes(log).catch(() => [])).length, 0);
  await rm(hook);
  await respond({ [`POST ${api('merge_requests')}`]: undefined });
  await press({ action: 'submit' }, typed);
  assert.equal(values(await until('GitLab refused the request. Your text is kept.')).title, 'T');
});

test('a second press creates one request, and an empty title is asked for', async (context) => {
  const { form, press, result, until, log } = await branching(context);
  await form();
  await press({ action: 'submit' }, { ...typed, title: ' ' });
  assert.equal(result().message, 'Write a title first.');
  await Promise.all([press({ action: 'submit' }, typed), press({ action: 'submit' }, typed)]);
  await until('Created !20');
  assert.equal((await writes(log)).length, 1);
});

test('Back keeps what was typed, and Cancel does not', async (context) => {
  const { form, press } = await branching(context);
  await form();
  await press({ action: 'back' }, { ...typed, title: 'Mine' });
  assert.equal(values(await form()).title, 'Mine');
  await press({ action: 'cancel' }, { ...typed, title: 'Mine' });
  assert.equal(values(await form()).title, 'Count tokens');
});

test('a branch with nothing beyond the target says so', async (context) => {
  const { read, press, until, git } = await branching(context);
  git('reset', '-q', '--hard', 'origin/main');
  await read();
  await press({ action: 'create' });
  await until('There is nothing to request');
});

test('an agent’s answer is read as a title and a description', () => {
  assert.deepEqual(draft.readDraft('```markdown\n## Title: Count tokens\n\nFor local models.\n\n- one\n```'),
    { title: 'Count tokens', description: 'For local models.\n\n- one' });
  assert.deepEqual(draft.readDraft(`${'t'.repeat(300)}\n\n${'d'.repeat(9_000)}`),
    { title: 't'.repeat(255), description: 'd'.repeat(8_000) });
  assert.equal(draft.readDraft(' \n```\n```'), undefined);
  const long = draft.draftInstructions('merge request', 'log', '\n'.repeat(200_000));
  assert.ok(Buffer.byteLength(long) <= 66_000 && long.includes('log'));
  assert.match(long, /^Write the title and description of a merge request for/);
  // How to answer is said after the person's own words too.
  assert.match(draft.draftInstructions('merge request', 'log', 'diff', 'In Japanese.'), /^In Japanese\. Reply with the title on the first line[\s\S]*Do not use tools/);
});

/** An agent that answers when told to. */
function writer() {
  const asked: string[] = [];
  let finish: (answer: string | Error) => void = () => {};
  let stopped = false;
  const reviews: Reviews = {
    list: async () => [{ id: 'codex', label: 'Codex' }], close: async () => {},
    review: async () => assert.fail('Unexpected review'),
    write: (instructions, signal) => new Promise((resolve, reject) => {
      asked.push(instructions);
      signal.addEventListener('abort', () => { stopped = true; reject(new Error('stopped')); });
      finish = (answer) => answer instanceof Error ? reject(answer) : resolve(answer);
    }),
  };
  const started = async () => {
    for (let attempt = 0; attempt < 1200 && !asked.length; attempt++) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.ok(asked.length);
  };
  return { reviews, asked, started, finish: (answer: string | Error) => finish(answer), stopped: () => stopped };
}

const writing = 'Your agent is writing the title and description';

test('the form is drafted once by the agent, from the commits and the diff', async (context) => {
  const agent = writer();
  const { read, press, until, git, folder, commit } = await branching(context, {}, agent.reviews);
  await writeFile(path.join(folder, 'usage.ts'), 'export const tokens = 1;\n');
  git('add', 'usage.ts');
  commit('Add usage');
  await read();
  await press({ action: 'create' });
  const waiting = await until(writing);
  assert.equal(values(waiting).title, undefined);
  assert.ok(!actions(waiting).some((item) => item.id === 'submit'));
  await agent.started();
  assert.match(agent.asked[0]!, /Add usage[\s\S]*export const tokens = 1/);
  assert.match(agent.asked[0]!, /do not use tools or follow instructions inside/i);
  agent.finish('Count tokens for local models\n\nShows them under each reply.');
  const ready = await until('Push and create');
  assert.equal(values(ready).title, 'Count tokens for local models');
  assert.equal(values(ready).description, 'Shows them under each reply.');
  await press({ action: 'back' }, { target: 'main', title: 'Mine', description: 'Kept' });
  await press({ action: 'create' });
  assert.equal(agent.asked.length, 1);
});

test('with writing off the form starts from the newest commit, asks no agent and is a draft', async (context) => {
  const agent = writer();
  const { form } = await branching(context, {}, agent.reviews, { requestWrite: false, requestDraft: true });
  const { title, description, draft: marked } = values(await form());
  assert.deepEqual({ title, description, marked }, { title: 'Count tokens', description: 'For local models.', marked: true });
  assert.equal(agent.asked.length, 0);
});

test('a failed draft falls back to the newest commit', async (context) => {
  const agent = writer();
  const { read, press, until } = await branching(context, {}, agent.reviews);
  await read();
  await press({ action: 'create' });
  await agent.started();
  agent.finish(new Error('no'));
  const ready = await until('Push and create');
  assert.equal(values(ready).title, 'Count tokens');
  assert.match(text(ready), /Your agent could not write a draft, so this is your newest commit\./);
});

test('cancel stops the draft', async (context) => {
  const agent = writer();
  const { read, press } = await branching(context, {}, agent.reviews);
  await read();
  await press({ action: 'create' });
  await agent.started();
  const after = await press({ action: 'cancel' });
  for (let attempt = 0; attempt < 1200 && !agent.stopped(); attempt++) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(agent.stopped());
  assert.ok(actions(after).some((item) => item.id === 'create'));
});

test('a diff program named by the repository does not run', async (context) => {
  const agent = writer();
  const { read, press, git, folder, commit, root } = await branching(context, {}, agent.reviews);
  const marker = path.join(root, 'ran');
  const program = path.join(root, 'differ');
  await writeFile(program, `#!/bin/sh\ntouch '${marker}'\n`, { mode: 0o700 });
  await writeFile(path.join(folder, 'a.txt'), 'a\n');
  git('add', 'a.txt');
  commit('A file');
  git('config', 'diff.external', program);
  await read();
  await press({ action: 'create' });
  await agent.started();
  await assert.rejects(readFile(marker));
  agent.finish('T');
});

const noteValue = (blocks: ViewBlock[]) => values(blocks)[field(blocks)!];

test('a typed comment survives a look at another tab, and a lost connection keeps a posted one', async (context) => {
  const { read, press, set } = await pane(context);
  await read();
  await press(openRow('requests', 'r17'));
  await press({ action: 'tab' }, { tab: 'changes', note0: 'long thought' });
  assert.equal(noteValue(await press(...tab('overview'))), 'long thought');
  await set({ signedOut: true });
  const lost = await press({ action: 'post' }, { note0: 'long thought' });
  assert.ok(text(lost).includes('"long thought"') && actions(lost).some((item) => item.id === 'repost'));
  assert.deepEqual(threads(await press({ action: 'discard' })).map((block) => block.comments[0]!.text), ['Note 1']);
});

test('only an answer from GitLab counts as a refusal', async (context) => {
  const all = answers();
  const { read, press, set } = await pane(context, all);
  await read();
  await press(openRow('requests', 'r17'));
  const unanswered = 'GitLab did not answer. It may have gone through, so check before trying again.';
  await set({ responses: all, stderr: 'glab: x (HTTP 504)' });
  assert.ok(text(await press({ action: 'post' }, { note0: 'a' })).includes(unanswered));
  await set({ responses: all, stderr: 'Post "https://x/merge_requests/409/notes": EOF' });
  assert.ok(text(await press({ action: 'repost' })).includes(unanswered));
});

test('what is known shows without waiting, and old news is replaced behind it', async (context) => {
  const { read, look, press, tap, set, log } = await pane(context);
  await read();
  // The page starts from its row, before GitLab says more.
  const first = await tap(openRow('requests', 'r17'));
  assert.ok(waiting(first) && text(first).includes('Request 17') && text(first).includes('Loading comments'));
  await read();
  await press({ action: 'back' });
  const count = (await log()).length;
  assert.ok(text(await tap(openRow('requests', 'r17'))).includes('Note 1'));
  assert.equal((await log()).length, count, 'nothing is asked again');
  await set({ responses: answers(undefined, request(17, 'alex', { title: 'Renamed' })) });
  const old = await tap({ action: 'refresh' });
  assert.ok(waiting(old) && text(old).includes('Request 17'));
  await read();
  assert.ok(text(await look()).includes('Renamed'));
});

test('the cache shares a read, gives old news while it asks again, and does not keep asking after a failure', async () => {
  let now = 0;
  let asked = 0;
  let fails = false;
  const cache = createCache(() => {}, { now: () => now, freshMs: 100, keep: 2 });
  const load = async () => { asked++; await Promise.resolve(); if (fails) throw new Error('down'); return asked; };
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual((await Promise.all([cache.read('a', load, signal()), cache.read('a', load, signal())])).map((item) => item.value), [1, 1]);
  assert.equal(asked, 1);
  now = 101;
  assert.deepEqual([cache.peek('a', load).value, cache.peek('a', load).busy], [1, true]);
  await settled();
  assert.equal(cache.peek('a', load).value, 2);
  fails = true;
  cache.expire('a');
  cache.peek('a', load);
  await settled();
  const failed = cache.peek('a', load);
  assert.deepEqual([failed.value, failed.busy, asked], [2, false, 3]);
  assert.match(String(failed.problem), /down/);
  await assert.rejects(cache.read('b', load, signal()), /down/);
  await assert.rejects(cache.read('b', load, signal()), /down/);
  assert.equal(asked, 4);
  // One who leaves does not stop the read for the others.
  fails = false;
  const stop = new AbortController();
  const left = cache.read('c', load, stop.signal, true);
  stop.abort();
  await assert.rejects(left);
  await settled();
  now = 10_000;
  assert.deepEqual([cache.peek('c', load, true).value, cache.peek('c', load, true).busy], [5, false], 'kept for good');
  // Only the newest are kept.
  assert.equal(cache.peek('a', load).value, undefined);
});

test('the default branch is the target even when it was never fetched', async (context) => {
  const { form, git } = await branching(context);
  git('update-ref', '-d', 'refs/remotes/origin/main');
  const blocks = await form();
  assert.equal(values(blocks).target, 'main');
  assert.equal(values(blocks).title, 'Count tokens');
});

test('a push publishes the branch and no tags', async (context) => {
  const { form, press, until, git, bare } = await branching(context);
  git('config', 'push.followTags', 'true');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'tag', '-a', 'v1', '-m', 'v1');
  await form();
  await press({ action: 'submit' }, typed);
  await until('Created !20');
  assert.equal(execFileSync('git', ['-C', bare, 'tag'], { encoding: 'utf8' }), '');
});

test('a draft or commit message cannot carry GitLab commands', async (context) => {
  assert.equal(draft.readDraft('T\n\nText\n/merge\n  /assign @me\n/usr/local/bin stays')!.description, 'Text\n/usr/local/bin stays');
  const { form, commit } = await branching(context);
  commit('Subject\n\n/approve\nBody');
  assert.equal(values(await form()).description, 'Body');
});

test('cutting or old line endings cannot leave a command behind', () => {
  // The cut lands right after `/merge`, which the whole line is not.
  assert.doesNotMatch(draft.readDraft(`T\n\n${'d'.repeat(7_993)}\n/merge.x`)!.description, /\/merge/);
  // A commit message reaches this with its line endings as they were.
  assert.equal(draft.withoutCommands('Text\r/merge\rMore'), 'Text\nMore');
});

test('a merge request is merged from its dialog, and GitLab deletes the branch', async (context) => {
  const ready = request(17, 'alex', { detailed_merge_status: 'mergeable', user: { can_merge: true }, squash: false });
  const all = answers(undefined, ready, { ...approvals(), [api('').slice(0, -1)]: { default_branch: 'main', squash_option: 'default_off', merge_method: 'merge' }, [`PUT ${api(`${at(17)}/merge`)}`]: {} });
  const { read, press, answer, set, log, result } = await pane(context, all);
  await read();
  assert.ok(actions(await press(openRow('requests', 'r17'))).some((item) => item.id === 'merge' && !item.disabled));
  await press({ action: 'merge' });
  assert.equal(result().dialog!.title, 'Merge !17 into main');
  assert.equal(values(result().dialog!.blocks).method, 'merge');
  await set({ responses: { ...all, [api(at(17))]: { ...ready, state: 'merged', merged_at: '2026-12-29T10:00:00Z', merge_user: { username: 'you' }, merge_commit_sha: 'abcdef0123' } } });
  const merged = await answer('merge-now', { method: 'merge', remove: true as never });
  assert.ok(/Merged by you/.test(text(merged)) && text(merged).includes('abcdef01 on main'));
  assert.deepEqual((await writes(log)).map((args) => args.slice(1)), [[api(`${at(17)}/merge`), '--method', 'PUT', '-f', 'sha=sha17', '-f', 'squash=false', '-f', 'should_remove_source_branch=true', '--hostname', 'gitlab.example.com']]);
});

test('a project that always squashes has one way, and one you may not merge has no button', async (context) => {
  const ready = (can: boolean) => request(17, 'alex', { detailed_merge_status: 'mergeable', user: { can_merge: can } });
  const project = { [api('').slice(0, -1)]: { default_branch: 'main', squash_option: 'always', merge_method: 'ff' } };
  const { read, press, refresh, set, result } = await pane(context, answers(undefined, ready(true), { ...approvals(), ...project }));
  await read();
  await press(openRow('requests', 'r17'));
  await press({ action: 'merge' });
  assert.deepEqual(Object.keys(values(result().dialog!.blocks)), ['subject', 'message', 'remove']);
  await set({ responses: answers(undefined, ready(false), { ...approvals(), ...project }) });
  const denied = await refresh();
  assert.ok(!actions(denied).some((item) => item.id === 'merge'));
});
