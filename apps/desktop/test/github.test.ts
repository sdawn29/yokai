import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { flatBlocks } from '@yokai/workbench-contract';
import { readAccounts } from '../src/git-providers/accounts';
import { github } from '../src/git-providers/github';
import { gitlab } from '../src/git-providers/gitlab';
import { openProject } from '../src/git-providers/repository';
import { created, readProblem, toolEnvironment, writeProblem } from '../src/git-providers/tool';
import { actions, openPane, openRow, rows, text, threads } from './fixtures/pull-requests';

/** A `gh` that answers from a file and keeps what it was asked. Queries are told apart by what they read. */
const fake = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'log'), JSON.stringify(args) + '\\n');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'state.json'), 'utf8'));
const say = (value) => process.stdout.write(JSON.stringify(value));
const fail = (words, code = 1) => { process.stderr.write(words); process.exitCode = code; };
if (args[0] === 'auth') process.exit(args[3] === state.known ? 0 : 1);
if (state.signedOut) fail('To get started with GitHub CLI, please run: gh auth login', 4);
else if (args[1] === 'graphql') {
  const query = args.find((arg) => arg.startsWith('query='));
  const number = (args.find((arg) => arg.startsWith('number=')) || '').slice(7);
  const part = query.includes('mergeStateStatus') ? 'merging' : query.includes('headRefName: $branch') ? 'from' : query.includes('pullRequests(') ? (query.includes('after: $after') ? 'list2' : 'list')
    : query.includes('reviewDecision') ? 'approvals' : query.includes('reviewThreads') ? 'comments' : query.includes('contexts(') ? 'checks'
    : query.includes('mergeable') ? 'request' : query.includes('pullRequest(') ? 'head' : 'main';
  const answer = state.graph[number ? part + number : part];
  if (answer === undefined) fail('gh: fixture-token Could not resolve (HTTP 404)');
  else { say({ data: { repository: answer }, ...(state.partial && { errors: [{ message: 'fixture-token' }] }) }); if (state.partial) fail('gh: refused'); }
} else {
  const answer = state.rest[(args.includes('--method') ? args[args.indexOf('--method') + 1] + ' ' : '') + args[1]];
  if (answer === undefined) fail(state.stderr || 'gh: fixture-token Unprocessable (HTTP 422)'); else say(answer);
}
`;

const signal = () => new AbortController().signal;
const page = { hasNextPage: false, endCursor: null, hasPreviousPage: false };
const who = (login: string | null) => ({ author: login && { login } });

function pull(number: number, author: string, more: object = {}) {
  return { number, title: `Request ${number}`, state: 'OPEN', isDraft: false, url: `https://github.com/group/repo/pull/${number}`, body: 'Keeps the model list.',
    createdAt: '2026-12-19T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z', headRefName: `branch-${number}`, headRefOid: `sha${number}`, baseRefName: 'main',
    isCrossRepository: false, totalCommentsCount: 2, ...who(author), reviewRequests: { nodes: [] }, mergeable: 'MERGEABLE', changedFiles: 2,
    labels: { nodes: [{ name: 'bug' }] }, commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] }, ...more };
}

const remark = (author: string | null, body: string, more: object = {}) => ({ body, createdAt: '2026-12-20T10:00:00Z', ...who(author), ...more });

const merging = (request: object = {}, repository: object = {}) => ({ defaultBranchRef: { name: 'main' }, squashMergeAllowed: true, mergeCommitAllowed: true, rebaseMergeAllowed: false,
  viewerDefaultMergeMethod: 'SQUASH', deleteBranchOnMerge: false, viewerPermission: 'WRITE', ...repository,
  pullRequest: { mergeStateStatus: 'BLOCKED', isMergeQueueEnabled: false, headRefOid: 'sha17', headRefName: 'branch-17', isCrossRepository: false, commits: { totalCount: 3 },
    viewerMergeHeadlineText: 'Request 17 (#17)', viewerMergeBodyText: '* one', ...request } });

function answers(graph: object = {}, rest: object = {}) {
  const pulls = [pull(17, 'alex'), pull(19, 'you', { headRefName: 'token-counts' })];
  return {
    graph: {
      main: { defaultBranchRef: { name: 'main' } },
      list: { defaultBranchRef: { name: 'main' }, pullRequests: { pageInfo: page, nodes: pulls } },
      request17: { pullRequest: pulls[0] }, request19: { pullRequest: pulls[1] }, head17: { pullRequest: { headRefOid: 'sha17' } },
      approvals17: { pullRequest: { reviewDecision: 'REVIEW_REQUIRED', latestOpinionatedReviews: { nodes: [] } } },
      approvals19: { pullRequest: { reviewDecision: null, latestOpinionatedReviews: { nodes: [] } } },
      checks17: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes: [
        { name: 'test', conclusion: 'FAILURE' }, { name: 'lint', conclusion: 'SUCCESS' }, { context: 'ci/old', state: 'ERROR' }] } } } }] } } },
      checks19: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: null } }] } } },
      comments17: { pullRequest: { comments: { pageInfo: page, nodes: [remark('mira', 'Nice'), remark(null, 'From before')] },
        reviews: { pageInfo: page, nodes: [remark('mira', 'Overall fine', { submittedAt: '2026-12-21T10:00:00Z' }), remark('mira', '')] },
        reviewThreads: { pageInfo: page, nodes: [
          { isResolved: false, isOutdated: false, path: 'src/cache.ts', line: 1, originalLine: 1, diffSide: 'RIGHT', subjectType: 'LINE', comments: { nodes: [remark('mira', 'Why?', { state: 'SUBMITTED' })] } },
          { isResolved: true, isOutdated: true, path: 'src/cache.ts', line: null, originalLine: 9, diffSide: 'LEFT', subjectType: 'LINE', comments: { nodes: [remark('mira', 'Old', { state: 'SUBMITTED' })] } },
          { isResolved: false, isOutdated: false, path: 'src/cache.ts', line: 2, diffSide: 'RIGHT', subjectType: 'LINE', comments: { nodes: [remark('you', 'Not sent yet', { state: 'PENDING' })] } },
        ] } } },
      comments19: { pullRequest: { comments: { pageInfo: page, nodes: [] }, reviews: { pageInfo: page, nodes: [] }, reviewThreads: { pageInfo: page, nodes: [] } } },
      merging17: merging(), merging19: merging({ headRefOid: 'sha19', headRefName: 'token-counts' }),
      ...graph,
    },
    rest: {
      user: { login: 'you' },
      'repos/group/repo/pulls/17/files?per_page=100': [
        { filename: 'src/cache.ts', status: 'modified', additions: 2, deletions: 1, patch: '@@ -1 +1,2 @@\n-before\n+after\n+more' },
        { filename: 'big.lock', status: 'modified', additions: 9000, deletions: 1 },
        { filename: 'logo.png', status: 'added', additions: 0, deletions: 0 }],
      'repos/group/repo/pulls/19/files?per_page=100': [],
      ...rest,
    },
  };
}

async function machine(context: TestContext, state: object = answers(), remote = 'git@github.com:group/repo.git') {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-github-')));
  const { PATH, HOME } = process.env;
  context.after(async () => { Object.assign(process.env, { PATH, HOME }); await rm(root, { recursive: true, force: true }); });
  // The person's own gh and its sign-in are never reached.
  await writeFile(path.join(root, 'gh'), fake, { mode: 0o700 });
  await writeFile(path.join(root, 'glab'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  Object.assign(process.env, { PATH: [root, '/usr/bin', '/bin'].join(path.delimiter), HOME: root });
  const set = (next: object) => writeFile(path.join(root, 'state.json'), JSON.stringify(next));
  await set(state);
  const folder = path.join(root, 'repo');
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args], { stdio: 'pipe', encoding: 'utf8' });
  execFileSync('git', ['init', '-q', '-b', 'token-counts', folder]);
  git('remote', 'add', 'origin', remote);
  const log = async () => (await readFile(path.join(root, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as string[]);
  return { root, folder, git, set, log, writes: async () => (await log()).filter((args) => args.includes('--method')) };
}

const pane = async (context: TestContext, state?: object, options?: Parameters<typeof openPane>[1]) => openPane(await machine(context, state), options);

test('a remote is matched to the provider that runs it', async (context) => {
  const { folder, git, set } = await machine(context);
  const at = async (url: string) => {
    git('remote', 'set-url', 'origin', url);
    const { provider, host, path: name } = await openProject(folder, signal());
    return [provider.id, host, name];
  };
  assert.deepEqual(await at('git@github.com:group/repo.git'), ['github', 'github.com', 'group/repo']);
  assert.deepEqual(await at('ssh://git@ssh.github.com:443/group/repo.git'), ['github', 'github.com', 'group/repo']);
  assert.deepEqual(await at('https://acme.ghe.com/group/repo'), ['github', 'acme.ghe.com', 'group/repo']);
  assert.deepEqual(await at('https://gitlab.com/a/b/c.git'), ['gitlab', 'gitlab.com', 'a/b/c']);
  // A company's own host is GitHub when gh is signed in to it, else GitLab.
  assert.equal((await at('git@code.example.com:group/repo.git'))[0], 'gitlab');
  await set({ ...answers(), known: 'code.example.com' });
  assert.equal((await at('git@code.example.com:group/repo.git'))[0], 'github');
  for (const other of ['git@bitbucket.org:a/b.git', 'https://github.com/a/b/c', '/local/path']) await assert.rejects(at(other), { problem: 'unsupported' }, other);
});

test('the list puts this branch first, and what waits for your review before the rest', async (context) => {
  const asked = pull(18, 'mira', { reviewRequests: { nodes: [{ requestedReviewer: { login: 'you' } }, { requestedReviewer: {} }] }, commits: { nodes: [] } });
  const all = answers();
  const { read } = await pane(context, { ...all, graph: { ...all.graph, list: { defaultBranchRef: { name: 'main' },
    pullRequests: { pageInfo: page, nodes: [...all.graph.list.pullRequests.nodes, asked] } } } });
  const blocks = await read();
  assert.deepEqual(rows(blocks, 'branch').map((row) => row.title), ['Request 19']);
  assert.deepEqual(rows(blocks, 'requests').map((row) => [row.group, row.id]), [['Waiting for your review', 'r18'], ['Others', 'r17']]);
  assert.match(rows(blocks, 'requests')[1]!.meta!, /^#17, alex, /);
  assert.deepEqual(rows(blocks, 'requests')[1]!.facts, [{ text: 'Checks failed', state: 'failed' }, { text: '2 comments', icon: 'comment' }]);
});

test('a second page of the list is asked for after the first, and no third', async (context) => {
  const more = (from: number) => ({ defaultBranchRef: { name: 'main' }, pullRequests: { pageInfo: { hasNextPage: true, endCursor: `end${from}` }, nodes: [pull(from, 'alex')] } });
  const { folder, log } = await machine(context, answers({ list: more(50), list2: more(40) }));
  const listed = await github.list(await openProject(folder, signal()), signal());
  assert.deepEqual([listed.requests.map((request) => request.number), listed.more, listed.main], [[50, 40], true, 'main']);
  assert.ok((await log()).some((args) => args.includes('after=end50')) && !(await log()).some((args) => args.includes('after=end40')));
});

test('a request shows what is left, its comments and its files', async (context) => {
  const { read, press } = await pane(context);
  await read();
  const overview = await press(openRow('requests', 'r17'));
  assert.deepEqual(rows(overview, 'left').map((row) => [row.title, row.facts?.map((fact) => fact.text)]),
    [['Checks failed', ['test', 'ci/old']], ['Approval needed', undefined], ['1 unresolved thread', undefined]]);
  assert.ok(text(overview).includes('https://github.com/group/repo/pull/17/checks'));
  const shown = threads(overview).map((block) => [block.comments[0]!.author, block.comments[0]!.text, block.resolved, block.outdated]);
  assert.deepEqual(shown[0], ['mira', 'Why?', false, undefined]);
  assert.deepEqual(new Set(shown.map((item) => item[1])), new Set(['Why?', 'Nice', 'From before', 'Overall fine', 'Old']), 'nothing empty or not sent yet');
  assert.equal(shown.find((item) => item[1] === 'From before')![0], 'ghost');
  assert.equal(shown.find((item) => item[1] === 'Old')![3], true);
  const files = rows(await press({ action: 'tab' }, { tab: 'changes' }), 'files');
  assert.deepEqual(files.map((row) => [row.title, row.lines, Boolean(row.open)]),
    [['cache.ts', { added: 2, removed: 1 }, true], ['big.lock', { added: 9000, removed: 1 }, false], ['logo.png', { added: 0, removed: 0 }, files[2]!.open !== undefined]]);
  assert.match(text([{ type: 'list', id: 'x', label: 'x', rows: [files[1]!] }]), /Too large to show/);
});

test('reviewers who asked for changes are named, and your approval cannot be taken back', async (context) => {
  const reviewed = (...nodes: [string, string][]) => ({ pullRequest: { reviewDecision: 'CHANGES_REQUESTED', latestOpinionatedReviews: { nodes: nodes.map(([login, state]) => ({ state, ...who(login) })) } } });
  const { read, press, refresh, set } = await pane(context, answers({ approvals17: reviewed(['mira', 'CHANGES_REQUESTED']) }));
  await read();
  const against = await press(openRow('requests', 'r17'));
  assert.ok(rows(against, 'left').some((row) => row.title === 'Changes requested' && row.meta === 'By mira'));
  assert.ok(actions(against).some((item) => item.id === 'approve'));
  await set(answers({ approvals17: reviewed(['you', 'APPROVED']) }));
  const mine = await refresh();
  assert.ok(text(mine).includes('You approved this'));
  assert.ok(!actions(mine).some((item) => /approve/.test(item.id)));
});

test('an approval names the commit shown, and one that moved on is not approved', async (context) => {
  const done = { 'POST repos/group/repo/pulls/17/reviews': { id: 1 } };
  const { read, press, set, asked, writes } = await pane(context, answers({}, done));
  await read();
  await press(openRow('requests', 'r17'));
  await set(answers({ head17: { pullRequest: { headRefOid: 'newer' } } }, done));
  assert.ok(text(await press({ action: 'approve' })).includes('New commits arrived. Read them, then approve again.'));
  assert.equal((await writes()).length, 0);
  await set(answers({}, done));
  await set(answers({ merging17: merging({ mergeStateStatus: 'CLEAN' }) }, done));
  await press({ action: 'approve' });
  // It was what the merge waited for.
  assert.deepEqual(foot(await read()), ['Ready to merge', true]);
  assert.deepEqual(asked.confirmed, ['Approve #17?', 'Approve #17?']);
  assert.deepEqual(await writes(), [['api', 'repos/group/repo/pulls/17/reviews', '--hostname', 'github.com', '--method', 'POST', '-f', 'event=APPROVE', '-f', 'commit_id=sha17']]);
});

test('a comment is sent as the text it is, and a refused one is kept', async (context) => {
  const { read, press, set, writes } = await pane(context);
  await read();
  await press(openRow('requests', 'r17'));
  const refused = text(await press({ action: 'post' }, { note0: '@file\nsecond' }));
  assert.ok(refused.includes('GitHub refused the comment.') && refused.includes('second') && !refused.includes('fixture-token'));
  await set({ ...answers(), stderr: 'gh: timed out (HTTP 502)' });
  assert.ok(text(await press({ action: 'repost' })).includes('GitHub did not answer. It may have gone through'));
  await set(answers({}, { 'POST repos/group/repo/issues/17/comments': { id: 1 } }));
  assert.ok(!text(await press({ action: 'repost' })).includes('not posted'));
  assert.deepEqual((await writes()).at(-1), ['api', 'repos/group/repo/issues/17/comments', '--hostname', 'github.com', '--method', 'POST', '-f', 'body=@file\nsecond']);
});

test('push and create opens a pull request from the branch', async (context) => {
  const nodes = [pull(17, 'alex')];
  const graph = { list: { defaultBranchRef: { name: 'main' }, pullRequests: { pageInfo: page, nodes } }, from: { pullRequests: { nodes: [] } },
    request20: { pullRequest: pull(20, 'you', { headRefName: 'token-counts' }) } };
  const fixture = await machine(context, answers(graph, { 'POST repos/group/repo/pulls': { number: 20 } }));
  const { root, folder, git } = fixture;
  const commit = (message: string) => git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', message);
  const bare = path.join(root, 'remote.git');
  commit('Base');
  execFileSync('git', ['clone', '-q', '--bare', folder, bare]);
  execFileSync('git', ['-C', bare, 'branch', '-m', 'token-counts', 'main']);
  await writeFile(path.join(root, 'ssh'), `#!/bin/sh\ncase "$*" in *receive-pack*) exec git-receive-pack '${bare}';; *) exec git-upload-pack '${bare}';; esac\n`, { mode: 0o700 });
  git('config', 'core.sshCommand', path.join(root, 'ssh'));
  git('config', 'ssh.variant', 'simple');
  git('fetch', '-q', 'origin');
  commit('Count tokens\n\nFor local models.');
  const { read, press, asked } = openPane(fixture);
  const until = async (words: string) => {
    for (let attempt = 0; attempt < 400; attempt++) {
      const blocks = await read();
      if (text(blocks).includes(words)) return blocks;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Never showed ${words}`);
  };
  assert.ok(actions(await read()).some((item) => item.label === 'Create pull request'));
  await press({ action: 'create' });
  const form = await until('Push and create');
  assert.ok(text(form).includes('New pull request'));
  await press({ action: 'submit' }, { target: 'main', title: 'Count tokens', description: 'D', draft: true as never });
  assert.ok(text(await until('Created #20')).includes('Reviewers can see it now.'));
  assert.equal(execFileSync('git', ['-C', bare, 'rev-parse', 'token-counts'], { encoding: 'utf8' }), git('rev-parse', 'HEAD'));
  assert.deepEqual(asked.trusted, ['push', 'push']);
  assert.deepEqual(await fixture.writes(), [['api', 'repos/group/repo/pulls', '--hostname', 'github.com', '--method', 'POST',
    '-f', 'head=token-counts', '-f', 'base=main', '-f', 'title=Count tokens', '-f', 'body=D', '-F', 'draft=true']]);
});

test('being signed out has its screen, and nothing gh printed is shown', async (context) => {
  const { read, set, refresh } = await pane(context, { ...answers(), signedOut: true });
  const signin = text(await read());
  assert.ok(signin.includes('Sign in to GitHub') && signin.includes('gh auth login --hostname github.com'));
  await set({ graph: {}, rest: { user: { login: 'you' } } });
  const failed = text(await refresh());
  assert.ok(failed.includes('Requests could not be loaded') && !failed.includes('fixture-token'));
});

test('an answer with a part refused still shows the rest', async (context) => {
  const { read } = await pane(context, { ...answers(), partial: true });
  const blocks = await read();
  assert.equal(rows(blocks, 'requests').length, 1);
  assert.ok(flatBlocks(blocks).every((block) => block.type !== 'notice'));
});

test('a program that is missing, signed out, refused or silent is told apart', () => {
  const why = (answer: Partial<Parameters<typeof readProblem>[0]>) => {
    const problem = writeProblem({ ok: false, out: '', missing: false, ...answer }, github, 'github.com');
    return 'why' in problem ? problem.why : problem.problem;
  };
  assert.equal(readProblem({ ok: false, out: '', missing: true }, github, 'github.com').problem, 'no-tool');
  assert.deepEqual([why({ missing: true }), why({ status: 4 }), why({ status: 1, http: 401 }), why({ status: 1, http: 409 }), why({ status: 1, http: 422 }), why({ status: 1, http: 500 }), why({})],
    ['no-tool', 'signin', 'signin', 'conflict', 'refused', 'unknown', 'unknown']);
  // Only gh ends with 4 for that.
  assert.equal(readProblem({ ok: false, out: '', missing: false, status: 4 }, gitlab, 'gitlab.com').problem, 'failed');
  assert.equal(created('{"number":20}', 'number'), 20);
  for (const out of ['', '{}', 'null', '{"number":"20"}']) assert.throws(() => created(out, 'number'), { why: 'unknown' }, out);
});

test('Settings hears who is signed in to each host, and that a tool is missing or signed out', async (context) => {
  const { root, set } = await machine(context);
  await rm(path.join(root, 'glab'));
  assert.deepEqual(await readAccounts(new AbortController().signal), { github: { state: 'signed-in', account: 'you on github.com' }, gitlab: { state: 'missing' } });
  await set({ signedOut: true });
  assert.deepEqual((await readAccounts(new AbortController().signal)).github, { state: 'signed-out' });
});

test('the tools get no token from the environment', async () => {
  const env = await toolEnvironment({ HOME: '/home', GH_TOKEN: 'fixture', GITHUB_TOKEN: 'fixture', GITLAB_TOKEN: 'fixture', GH_DEBUG: 'api', GH_CONFIG_DIR: '/config' });
  assert.ok(!JSON.stringify(env).includes('fixture'));
  assert.deepEqual([env.HOME, env.GH_CONFIG_DIR, env.GH_DEBUG, env.GH_PROMPT_DISABLED], ['/home', '/config', undefined, '1']);
});

/** What the footer says and whether Merge can be pressed. */
const foot = (blocks: Awaited<ReturnType<Awaited<ReturnType<typeof pane>>['read']>>) => {
  const last = blocks.at(-1);
  const merge = actions(blocks).find((item) => item.id === 'merge');
  return [last?.type === 'footer' ? last.text : undefined, merge && !merge.disabled];
};
const merges = 'PUT repos/group/repo/pulls/17/merge';
const branch = 'DELETE repos/group/repo/git/refs/heads/branch-17';

test('merging asks how, sends the commit shown and deletes the branch', async (context) => {
  const all = answers({ merging17: merging({ mergeStateStatus: 'CLEAN' }) }, { [merges]: { merged: true }, [branch]: {} });
  const { read, press, answer, set, writes, result, asked } = await pane(context, all);
  await read();
  assert.deepEqual(foot(await press(openRow('requests', 'r17'))), ['Ready to merge', true]);
  await press({ action: 'merge', args: 'sha17' } as never);
  const dialog = result().dialog!;
  assert.equal(dialog.title, 'Merge #17 into main');
  assert.deepEqual(rows(dialog.blocks, 'what').map((row) => [row.title, row.meta]), [['branch-17', '3 commits'], ['Checks failed', undefined]]);
  assert.ok(text(dialog.blocks).includes('3 commits become one on main.') && text(dialog.blocks).includes('Request 17 (#17)'));
  // The other way has no commit of its own to name.
  await answer('method', { method: 'merge' });
  assert.ok(text(result().dialog!.blocks).includes('3 commits are kept and joined to main.') && !text(result().dialog!.blocks).includes('Commit title'));
  await answer('method', { method: 'squash' });
  const done = { ...pull(17, 'alex'), state: 'MERGED', mergedAt: '2026-12-29T10:00:00Z', mergedBy: { login: 'you' }, mergeCommit: { abbreviatedOid: 'abc1234' } };
  await set({ ...all, graph: { ...all.graph, request17: { pullRequest: done } } });
  const blocks = await answer('merge-now', { method: 'squash', subject: 'Keep the list', message: 'Between launches.', remove: true as never });
  assert.equal(result().close, true);
  assert.deepEqual(asked.confirmed, []);
  assert.ok(/Merged by you/.test(text(blocks)) && text(blocks).includes('abc1234 on main'));
  assert.deepEqual(await writes(), [
    ['api', 'repos/group/repo/pulls/17/merge', '--hostname', 'github.com', '--method', 'PUT', '-f', 'sha=sha17', '-f', 'merge_method=squash', '-f', 'commit_title=Keep the list', '-f', 'commit_message=Between launches.'],
    ['api', 'repos/group/repo/git/refs/heads/branch-17', '--hostname', 'github.com', '--method', 'DELETE']]);
});

test('merging starts with the chosen method where it is allowed, and keeps the branch when told to', async (context) => {
  const all = answers({ merging17: merging({ mergeStateStatus: 'CLEAN' }) });
  const open = async (requestMethod: 'merge' | 'rebase') => {
    const { read, press, result } = await pane(context, all, { preferences: { requestMethod, requestDeleteBranch: false } });
    await read();
    await press(openRow('requests', 'r17'));
    await press({ action: 'merge', args: 'sha17' } as never);
    return Object.fromEntries(flatBlocks(result().dialog!.blocks).flatMap((block) => block.type === 'field' ? [[block.id, block.value]] : []));
  };
  assert.deepEqual(await open('merge'), { method: 'merge', remove: false });
  // This project does not allow it, so its own first way stands.
  assert.equal((await open('rebase')).method, 'squash');
});

test('a branch that stays, a refusal, new commits and silence are told apart', async (context) => {
  const ready = (rest = {}) => answers({ merging17: merging({ mergeStateStatus: 'CLEAN' }) }, rest);
  const all = ready({ [merges]: { merged: true } });
  const { read, press, answer, set } = await pane(context, all);
  await read();
  await press(openRow('requests', 'r17'));
  const merge = async (state: object) => {
    await press({ action: 'merge' });
    await set(state);
    return text(await answer('merge-now', { method: 'squash', subject: 'T', message: '', remove: true as never }));
  };
  assert.ok((await merge(all)).includes('Merged, but the branch is still there'));
  const refused = await merge({ ...ready(), stderr: 'gh: fixture-token not allowed (HTTP 405)' });
  assert.ok(refused.includes('GitHub refused the merge.') && !refused.includes('fixture-token'));
  assert.ok((await merge({ ...ready(), stderr: 'gh: bad gateway (HTTP 502)' })).includes('It may have been merged. Check before trying again.'));
  await merge({ ...ready(), stderr: 'gh: Head branch was modified (HTTP 409)' });
  const moved = await read();
  assert.deepEqual(foot(moved), ['Read the new commits first', false]);
  await press({ action: 'merge-read' });
  assert.deepEqual(foot(await read()), ['Ready to merge', true]);
});

test('merging is offered only when it can be done, and says why not', async (context) => {
  const { read, press, refresh, set, writes } = await pane(context);
  await read();
  await press(openRow('requests', 'r17'));
  const said = async (request: object, repository: object = {}) => {
    await set(answers({ merging17: merging(request, repository) }));
    await refresh();
    return foot(await read());
  };
  assert.deepEqual(await said({ mergeStateStatus: 'UNSTABLE' }), ['Can be merged', true]);
  assert.equal((await said({ mergeStateStatus: 'BLOCKED' }))[1], false);
  // The page and the merge are read apart, so one of an older commit waits for the other.
  assert.equal((await said({ headRefOid: 'older' }))[1], undefined);
  assert.deepEqual((await said({ mergeStateStatus: 'CLEAN' }, { viewerPermission: 'READ' }))[1], undefined);
  assert.deepEqual((await said({ mergeStateStatus: 'CLEAN', isMergeQueueEnabled: true }))[1], undefined);
  assert.equal((await writes()).length, 0);
});
