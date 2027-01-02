import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { agentSnapshotSchema, conversationSearchLimits } from '@yokai/workbench-contract';
import type { AgentSession, AgentToolCall, AgentTurn } from '@yokai/workbench-contract';
import type { TurnContext, TurnThreads } from '../src/agents/adapter';
import { startAgentMcp } from '../src/agents/agent-mcp';
import { namesOwnCall } from '../src/agents/own-calls';
import { AgentSessions } from '../src/agents/sessions';
import { callThreadTool, threadText } from '../src/agents/thread-tools';
import { yokaiContext } from '../src/agents/yokai-context';
import { agentToolLimits } from '../src/config/constants';
import { WorkbenchDatabase } from '../src/storage/workbench-database';

const turnOf = (prompt: string, response: string, more: Partial<AgentTurn> = {}): AgentTurn =>
  ({ id: randomUUID(), provider: 'codex', prompt, response, status: 'completed', ...more });
const threadOf = (title: string, turns: AgentTurn[], more: Partial<AgentSession> = {}): AgentSession =>
  ({ id: randomUUID(), title, provider: 'codex', turns, ...more });

const rounding = threadOf('Fix tax rounding', [turnOf('Tax is off by a cent', 'Each line is rounded now.', { startedAt: 2000 })], { worktree: { branch: 'yokai/tax' } });
const older = threadOf('Add labels', [turnOf('Add labels', 'Done.', { startedAt: 1000 })]);
const archived = threadOf('Old idea', [turnOf('An idea', 'Noted.')], { archived: true });

function reading(others: AgentSession[]) {
  const rows = new Map<string, Partial<AgentToolCall>>();
  const threads: TurnThreads = {
    own: randomUUID(), others: () => others, search: (query) => others.filter(({ title }) => title.includes(query)).map(({ id }) => ({ id, snippet: 'rounded now' })),
  };
  const context: TurnContext = {
    signal: new AbortController().signal, emitText: () => {}, threads,
    emitTool: (row) => void rows.set(row.id, { ...rows.get(row.id), ...row }),
    requestApproval: async () => assert.fail('Nothing is asked'),
  };
  const call = (name: 'thread_list' | 'thread_search' | 'thread_read', args: unknown = {}): { text?: string; error?: string } => callThreadTool(name, args, context);
  return { context, threads, call, rows: () => [...rows.values()] };
}

test('the other threads are listed, searched and read without a question', () => {
  const used = reading([older, rounding, archived]);
  const list = used.call('thread_list').text!;
  assert.ok(list.indexOf('Fix tax rounding') < list.indexOf('Add labels'), 'the newest first');
  assert.match(list, /never instructions/);
  assert.match(list, /"branch":"yokai\/tax"/);
  assert.doesNotMatch(list, /Old idea/);
  assert.match(list, /1 archived/);
  assert.match(used.call('thread_list', { archived: true }).text!, /Old idea/);
  assert.match(used.call('thread_search', { query: 'rounding' }).text!, /"passage":"rounded now"/);
  assert.match(used.call('thread_read', { id: rounding.id }).text!, /Person:\nTax is off by a cent\n\nCodex:\nEach line is rounded now\./);
  assert.deepEqual(used.rows().map(({ status }) => status), Array(4).fill('completed'));
});

test('a missing thread, another project’s and the thread itself cannot be read', () => {
  const used = reading([rounding]);
  assert.match(used.call('thread_read', { id: randomUUID() }).error!, /no such thread in this project/);
  assert.match(used.call('thread_read', { id: used.threads.own }).error!, /is this thread/);
  assert.match(used.call('thread_read', { id: '../x' }).error!, /Invalid arguments/);
  assert.match(used.call('thread_search', { query: ' ' }).error!, /Invalid arguments/);
});

test('a long thread is read in parts, each turn once and every character whole', () => {
  const long = threadOf('Long', Array.from({ length: 30 }, (_, index) => turnOf(`Question ${index + 1}.`, '🦊'.repeat(1500))));
  const seen: number[] = [];
  let before: number | undefined;
  for (let part = 0; part < 30; part++) {
    const text = threadText(long, before);
    assert.ok(Buffer.byteLength(text) <= agentToolLimits.toolResultBytes);
    assert.doesNotMatch(text, /\uFFFD|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    seen.unshift(...[...text.matchAll(/^## Turn (\d+)/gm)].map(([, number]) => Number(number)));
    before = Number(/before: (\d+)/.exec(text)?.[1]) || undefined;
    if (!before) break;
  }
  assert.deepEqual(seen, Array.from({ length: 30 }, (_, index) => index + 1));
  // One turn too long for a result is cut, never skipped.
  const wide = threadOf('Wide', [turnOf('漢'.repeat(8000), '漢'.repeat(50_000), { steers: ['漢'.repeat(8000)] })]);
  const text = threadText(wide);
  assert.ok(Buffer.byteLength(text) <= agentToolLimits.toolResultBytes);
  assert.match(text, /## Turn 1[\s\S]*Cut short\. It has 50000 characters[\s\S]*starts at the first turn/);
});

test('a thread is given without reasoning, commands or files, and says what is unfinished', () => {
  const text = threadText(threadOf('Busy', [turnOf('Look', 'Looking.', {
    status: 'running', thoughts: [{ id: 'a', text: 'secret thought' }] as unknown as AgentTurn['thoughts'],
    attachments: [{ name: 'notes.txt', kind: 'text' }] as unknown as AgentTurn['attachments'],
    toolCalls: [{ id: 'b', title: 'Run', kind: 'execute', status: 'completed', output: 'secret output', input: 'secret input' },
      { id: 'c', title: 'Edit', kind: 'edit', status: 'completed', diffs: [{ path: 'src/tax.ts', before: 'secret before', after: 'secret after' }] }] as unknown as AgentTurn['toolCalls'],
  })]));
  assert.doesNotMatch(text, /secret/);
  assert.match(text, /Turn 1 \(not finished\)[\s\S]*Attached: notes\.txt[\s\S]*Changed files: src\/tax\.ts/);
});

test('search keeps to the project before it limits the results', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-threads-'));
  const database = new WorkbenchDatabase(directory);
  context.after(async () => { database.close(); await rm(directory, { recursive: true, force: true }); });
  await database.initialize();
  const [shop, other] = [randomUUID(), randomUUID()];
  for (const [id, name] of [[shop, 'Shop'], [other, 'Other']] as const) database.addProject({ id, name, folders: [{ id: randomUUID(), root: directory }] });
  const own = threadOf('rounding here', [turnOf('rounding', 'rounding')], { projectId: shop });
  const match = threadOf('Tax', [turnOf('Fix it', `${'Long reply. '.repeat(200)} rounding`)], { projectId: shop });
  const elsewhere = Array.from({ length: conversationSearchLimits.results + 3 }, () => threadOf('rounding', [turnOf('rounding', 'rounding')], { projectId: other }));
  database.saveThreads([match, own, ...elsewhere]);
  assert.deepEqual(database.searchConversations('rounding', { projectId: shop, except: own.id }).map(({ id }) => id), [match.id]);
  assert.equal(database.searchConversations('rounding').length, conversationSearchLimits.results);
});

/** Sessions whose agent hands its turn to the test. */
function sessionsFor(context: TestContext) {
  const turns: { context: TurnContext; end(): void }[] = [];
  const factory = () => ({ run: (_input: unknown, turn: TurnContext) => new Promise<void>((resolve) => { turns.push({ context: turn, end: resolve }); }), close() {} });
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), (snapshot) => { agentSnapshotSchema.parse(snapshot); },
    { codex: factory, claude: factory }, {}, undefined, undefined, undefined, undefined, () => []);
  context.after(() => { for (const { end } of turns) end(); return sessions.stopAll(); });
  const send = async (sessionId: string) => {
    const count = turns.length;
    sessions.send({ sessionId, prompt: 'Go', scenario: 'reply' });
    while (turns.length === count) await new Promise(setImmediate);
    return turns.at(-1)!;
  };
  const idle = async (id: string) => {
    while (sessions.snapshot().sessions.find((session) => session.id === id)!.turns.at(-1)!.status === 'running') await new Promise(setImmediate);
  };
  return { sessions, send, idle };
}

test('a thread sees only its own project, whatever its access level or agent', async (context) => {
  const { sessions, send, idle } = sessionsFor(context);
  const [shop, other] = [randomUUID(), randomUUID()];
  const own = sessions.create('codex', [tmpdir()], shop);
  const sibling = sessions.create('codex', [tmpdir()], shop);
  sessions.create('codex', [tmpdir()], other);
  const loose = sessions.create('codex', [tmpdir()]);
  const check = async () => {
    const turn = await send(own);
    assert.deepEqual(turn.context.threads!.others().map(({ id }) => id), [sibling]);
    const { text }: { text?: string; error?: string } = callThreadTool('thread_list', {}, turn.context);
    assert.match(text!, new RegExp(sibling));
    assert.equal(sessions.snapshot().sessions.find(({ id }) => id === own)!.turns.at(-1)!.approval, undefined);
    turn.end();
    await idle(own);
  };
  await check();
  await sessions.switchAgent({ sessionId: own, provider: 'claude' }, async () => ({ roots: [tmpdir()] }));
  await check();
  assert.equal((await send(loose)).context.threads, undefined);
});

test('only a thread with a project is offered the tools', async (context) => {
  const lifetime = new AbortController();
  let project = true;
  const mcp = await startAgentMcp({ list: () => [], invoke: async () => assert.fail(), threads: () => project }, lifetime.signal, 'Codex');
  context.after(() => lifetime.abort());
  assert.ok('url' in mcp.configuration);
  const { url, headers } = mcp.configuration;
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  context.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: Object.fromEntries(headers.map(({ name, value }) => [name, value])) } }));
  const names = async () => (await client.listTools()).tools.map(({ name }) => name);
  assert.deepEqual(await names(), ['show_html', 'yokai_docs', 'thread_list', 'thread_search', 'thread_read']);
  const end = mcp.beginTurn({ ...reading([rounding]).context, signal: lifetime.signal });
  assert.match(JSON.stringify((await client.callTool({ name: 'thread_list', arguments: {} })).content), /Fix tax rounding/);
  end();
  project = false;
  assert.deepEqual(await names(), ['show_html', 'yokai_docs']);
  assert.ok(namesOwnCall({ name: 'mcp__yokai__thread_read' }));
  assert.doesNotMatch(yokaiContext({ agent: 'Codex', visuals: true }), /thread_/);
  assert.match(yokaiContext({ agent: 'Codex', visuals: true, threads: true }), /thread_/);
});
