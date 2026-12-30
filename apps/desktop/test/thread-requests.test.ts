import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { requestAddress, sameRequest } from '@yokai/workbench-contract';
import type { AgentSession, AgentToolCall, ThreadRequest } from '@yokai/workbench-contract';
import { createThreadRequests, openedRequests } from '../src/git-providers/threads';

const signal = () => new AbortController().signal;
const page = (number: number) => `https://github.com/group/repo/pull/${number}`;
const call = (more: Partial<AgentToolCall>): AgentToolCall => ({ id: randomUUID(), title: 'Run', status: 'completed', responseOffset: 0, precedingPages: 0, ...more });

test('only the address of a request’s own page is one', () => {
  assert.deepEqual(requestAddress(page(17)), { host: 'github.com', path: 'group/repo', number: 17 });
  assert.deepEqual(requestAddress('https://gitlab.example.com:8443/a/b/c/-/merge_requests/4/'), { host: 'gitlab.example.com:8443', path: 'a/b/c', number: 4 });
  for (const other of [`${page(17)}/files`, `${page(17)}#issuecomment-1`, `${page(17)}?w=1`, 'https://github.com/group/repo/pull/new/x', 'https://me:pw@github.com/a/b/pull/1',
    'https://github.com/group/repo/issues/17', '#17', 'file:///a/b/pull/1']) assert.equal(requestAddress(other), undefined, other);
  assert.ok(sameRequest(page(17), 'https://GitHub.com/Group/Repo/pull/17/') && !sameRequest(page(17), page(18)));
});

test('a request is found where a command or a tool opened it, and not where one is mentioned', () => {
  const numbers = (more: Partial<AgentToolCall>) => openedRequests(call(more)).map(({ number }) => number);
  assert.deepEqual(numbers({ command: 'git push && gh pr create --fill', output: `remote: Create a pull request by visiting:\nremote:   https://github.com/group/repo/pull/new/x\n${page(17)}\n` }), [17]);
  assert.deepEqual(numbers({ command: 'gh pr create -t a; gh pr create -t b', terminalOutput: `${page(17)}\r\n${page(18)}` }), [17, 18]);
  assert.deepEqual(numbers({ command: 'glab mr create -f', output: '!4 Title (x)\n https://gitlab.com/a/b/-/merge_requests/4\n' }), [4]);
  assert.deepEqual(numbers({ command: 'gh pr create', output: `Follows ${page(12)}` }), []);
  assert.deepEqual(numbers({ command: 'gh pr view 17', output: page(17) }), []);
  assert.deepEqual(numbers({ command: 'gh pr create', output: page(17), status: 'failed' }), []);
  const answer = JSON.stringify({ html_url: page(21), body: page(3) });
  assert.deepEqual(numbers({ name: 'mcp__github__create_pull_request', output: answer }), [21]);
  assert.deepEqual(numbers({ name: 'mcp__github__create_pull_request', output: JSON.stringify([{ text: answer }]) }), [21]);
  assert.deepEqual(numbers({ name: 'mcp__github__create_pull_request_review', output: answer }), []);
});

/** A `gh` that knows a few requests: their state, and the branch of each. */
const fake = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'log'), args.join(' ') + '\\n');
const { requests, down } = JSON.parse(fs.readFileSync(path.join(__dirname, 'state.json'), 'utf8'));
if (down) { process.stderr.write('gh: (HTTP 502)'); process.exit(1); }
const value = (name) => (args.find((arg) => arg.startsWith(name + '=')) || '').slice(name.length + 1);
const query = value('query');
const drawn = ([number, { state = 'OPEN', checks = null, merge = 'BLOCKED', branch = 'b' + number, draft = false }]) => ({ number: Number(number), title: 'Request ' + number, state, isDraft: draft,
  url: 'https://github.com/group/repo/pull/' + number, headRefName: branch, headRefOid: 'sha' + number, baseRefName: 'main', isCrossRepository: false, author: { login: 'you' }, mergeStateStatus: merge,
  commits: { totalCount: 1, nodes: [{ commit: { statusCheckRollup: checks && { state: checks, contexts: { nodes: [] } } } }] } });
const all = Object.entries(requests).map(drawn);
const one = all.find((item) => item.number === Number(value('number')));
if (args[1] === 'user') process.stdout.write('{"login":"you"}');
else if (query.includes('pullRequests(')) process.stdout.write(JSON.stringify({ data: { repository: { pullRequests: { nodes: all.filter((item) => item.state === 'OPEN' && item.headRefName === value('branch')) } } } }));
else if (one) process.stdout.write(JSON.stringify({ data: { repository: { viewerPermission: 'WRITE', squashMergeAllowed: true, pullRequest: one } } }));
else { process.stderr.write('gh: not found (HTTP 404)'); process.exit(1); }
`;

async function machine(context: TestContext, sessions: AgentSession[]) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-threads-')));
  const { PATH, HOME } = process.env;
  await writeFile(path.join(root, 'gh'), fake, { mode: 0o700 });
  Object.assign(process.env, { PATH: [root, '/usr/bin', '/bin'].join(path.delimiter), HOME: root });
  const folder = path.join(root, 'repo');
  execFileSync('git', ['init', '-q', folder]);
  execFileSync('git', ['-C', folder, 'remote', 'add', 'origin', 'git@github.com:group/repo.git']);
  const set = (requests: object, down = false) => writeFile(path.join(root, 'state.json'), JSON.stringify({ requests, down }));
  await set({});
  let threads = sessions;
  let time = Date.now();
  const requests = createThreadRequests({ threads: () => threads, folder: async () => folder, now: () => time, save(id, request) {
    change(id, (session) => ({ requests: [...(session.requests ?? []).filter(({ url }) => url !== request.url), request] }));
  } });
  function change(id: string, next: (session: AgentSession) => Partial<AgentSession>) {
    threads = threads.map((session) => session.id === id ? { ...session, ...next(session) } : session);
    requests.seen(threads);
  }
  requests.seen(threads);
  context.after(async () => { requests.close(); Object.assign(process.env, { PATH, HOME }); await rm(root, { recursive: true, force: true }); });
  const states = (id = sessions[0]!.id) => (threads.find((session) => session.id === id)?.requests ?? []).map(({ number, state }) => [number, state]);
  const until = async (expected: unknown, id?: string) => {
    for (let attempt = 0; attempt < 400 && JSON.stringify(states(id)) !== JSON.stringify(expected); attempt++) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.deepEqual(states(id), expected);
  };
  const log = async () => (await readFile(path.join(root, 'log'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);
  return { folder, set, requests, change, until, log, states, later: (ms: number) => { time += ms; requests.tick(); } };
}

const thread = (more: Partial<AgentSession> = {}): AgentSession => ({ id: randomUUID(), title: 'T', provider: 'codex',
  turns: [{ id: randomUUID(), prompt: 'Open one', response: '', status: 'running', startedAt: Date.now() } as AgentSession['turns'][number]], ...more });
const ran = (session: AgentSession, ...toolCalls: AgentToolCall[]): Partial<AgentSession> => ({ turns: [{ ...session.turns[0]!, toolCalls }] });
const ends = (session: AgentSession): Partial<AgentSession> => ({ turns: [{ ...session.turns[0]!, status: 'completed' }] });
const create = (number: number) => call({ command: 'gh pr create', output: page(number) });

test('a thread keeps every request its agent opened, and follows them until they end', async (context) => {
  const session = thread();
  const { set, change, until, later, log } = await machine(context, [session]);
  await set({ 17: { checks: 'PENDING' }, 18: { draft: true } });
  change(session.id, (current) => ran(current, create(17), create(18), call({ command: 'gh pr create', output: 'https://github.com/other/repo/pull/3' })));
  await until([[17, 'checking'], [18, 'draft']]);
  await set({ 17: { checks: 'SUCCESS', merge: 'CLEAN' }, 18: { checks: 'FAILURE' } });
  change(session.id, ends);
  await until([[17, 'ready'], [18, 'failed']]);
  await set({ 17: { state: 'MERGED' }, 18: { state: 'CLOSED' } });
  later(60_000);
  later(5 * 60_000);
  await until([[17, 'merged'], [18, 'closed']]);
  // What has ended is not asked about again.
  const before = (await log()).length;
  later(60 * 60_000);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal((await log()).length, before);
});

test('a request opened by hand is found by the thread’s own branch, and one from a shared checkout is not', async (context) => {
  const own = thread({ worktree: { branch: 'mine' } });
  const shared = thread();
  const { set, change, until, states } = await machine(context, [own, shared]);
  await set({ 20: { branch: 'mine' }, 21: { branch: 'other' } });
  change(shared.id, ends);
  change(own.id, ends);
  await until([[20, 'review']], own.id);
  assert.deepEqual(states(shared.id), []);
});

test('a host that does not answer leaves what was known, and is asked again', async (context) => {
  const session = thread();
  const { set, change, until, later, requests, folder } = await machine(context, [session]);
  await set({}, true);
  change(session.id, (current) => ran(current, create(17)));
  change(session.id, ends);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await until([]);
  await set({ 17: {} });
  later(6 * 60_000);
  await until([[17, 'review']]);
  await set({ 17: { checks: 'FAILURE' } });
  await requests.outdated(folder);
  await until([[17, 'failed']]);
  await set({ 17: {} }, true);
  await requests.outdated(folder);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await until([[17, 'failed']]);
});

test('a link is described only for the thread’s own project', async (context) => {
  const { set, requests, folder } = await machine(context, [thread()]);
  await set({ 17: { checks: 'SUCCESS', merge: 'CLEAN' } });
  assert.deepEqual(await requests.describe(folder, page(17), signal()), { url: page(17), number: 17, mark: '#', title: 'Request 17', source: 'b17', target: 'main', state: 'ready' } satisfies ThreadRequest);
  assert.equal(await requests.describe(folder, page(99), signal()), null);
  assert.equal(await requests.describe(folder, 'https://github.com/other/repo/pull/17', signal()), null);
  assert.equal(await requests.describe(undefined, page(17), signal()), null);
  assert.equal(await requests.numberOf(folder, page(17), signal()), 17);
  assert.equal(await requests.numberOf(folder, 'https://github.com/other/repo/pull/17', signal()), undefined);
});
