import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { isLocalAddress, webAddress } from '@yokai/workbench-contract';
import type { AgentToolCall } from '@yokai/workbench-contract';
import { approvesWithoutAsking } from '../src/agents/access';
import type { ApprovalSubject } from '../src/agents/access';
import type { TurnContext } from '../src/agents/adapter';
import { startAgentMcp } from '../src/agents/agent-mcp';
import { browserTools, callBrowserTool } from '../src/agents/browser-tools';
import { namesOwnCall } from '../src/agents/own-calls';
import { yokaiContext } from '../src/agents/yokai-context';
import { SavedPages } from '../src/main/saved-pages';
import { sitesAllowedBy, siteOf } from '../src/shared/browse';
import type { BrowseAction, BrowseResult } from '../src/shared/browse';

test('an address is read as a person types it, and only the web is one', () => {
  for (const [typed, address] of [
    ['example.com', 'https://example.com/'], ['localhost:5173/cart', 'http://localhost:5173/cart'], ['127.0.0.1:80', 'http://127.0.0.1/'],
    [' https://example.com/a?b=c ', 'https://example.com/a?b=c'],
  ] as const) assert.equal(webAddress(typed), address);
  for (const refused of ['', 'hello there', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', 'yokai://workbench/', 'https://me:secret@example.com']) {
    assert.equal(webAddress(refused), undefined, refused);
  }
});

test('only this computer counts as local', () => {
  for (const url of ['http://localhost:3000/', 'http://app.localhost/', 'http://127.0.0.1:8080/', 'http://[::1]/']) assert.equal(isLocalAddress(url), true, url);
  for (const url of ['https://localhost.example.com/', 'https://127.0.0.1.example.com/', 'https://example.com/localhost', 'http://192.168.1.5/']) assert.equal(isLocalAddress(url), false, url);
});

test('allowing a site allows that site and no other', () => {
  const allowed = sitesAllowedBy('https://example.com/a');
  assert.ok(allowed.includes(siteOf('https://example.com/b')!));
  for (const other of ['https://mail.example.com/', 'https://example.com.evil.test/', 'https://example.com:8443/']) assert.ok(!allowed.includes(siteOf(other)!), other);
});

test('a site is asked about unless the thread has full access', () => {
  assert.equal(approvesWithoutAsking('full', 'site', []), true);
  for (const level of ['ask', 'edit', 'auto'] as const) assert.equal(approvesWithoutAsking(level, 'site', []), false, level);
});

test('an agent’s own report of a browser call is known by its whole name', () => {
  for (const title of ['yokai__browser_open', 'mcp__yokai__browser_read', 'yokai · browser_click', 'yokai: browser_type', 'mcp__yokai__dev_server_start']) assert.ok(namesOwnCall({ title }), title);
  for (const title of ['browser_open', 'yokai__browser_open; rm -rf /', 'evil: yokai: browser_open', 'yokai__show_html', 'yokai__browser_launch', '']) assert.ok(!namesOwnCall({ title }), title);
});

test('open pages are saved for the next start, and nothing unsafe is', (context) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'yokai-pages-'));
  context.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'workbench', 'browser-pages.json');
  const [one, two] = [randomUUID(), randomUUID()];
  const pages = new SavedPages(file);
  pages.set({ sessionId: one, slot: 'browser', url: 'http://localhost:5173/', title: 'Shop' });
  pages.set({ sessionId: one, slot: 'browser-2', url: 'https://example.com/', title: '' });
  pages.set({ sessionId: two, slot: 'browser', url: 'https://example.com/', title: 'Example' });
  pages.set({ sessionId: two, slot: 'browser-3', url: 'https://me:secret@example.com/', title: '' });
  pages.remove(one, 'browser-2');
  pages.flush();
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /secret/);
  const next = new SavedPages(file);
  assert.deepEqual(next.of(one), [{ sessionId: one, slot: 'browser', url: 'http://localhost:5173/', title: 'Shop' }]);
  // A page that moved to an address that is not kept must not return as the one before it.
  next.set({ sessionId: one, slot: 'browser', url: 'https://me:secret@example.com/', title: '' });
  assert.deepEqual(next.of(one), []);
  next.remove(two);
  next.flush();
  assert.deepEqual(new SavedPages(file).of(two), []);
  writeFileSync(file, '{"version":1,"pages":[{"url":"file:///etc/passwd"}]}');
  assert.deepEqual(new SavedPages(file).of(one), []);
});

/** A turn whose pages give these answers in order. */
function turn(answers: BrowseResult[], decide: () => 'approved' | 'denied' = () => 'approved') {
  const actions: BrowseAction[] = [];
  const asked: { title: string; subject?: ApprovalSubject; reason?: string }[] = [];
  const allowed: string[] = [];
  const rows = new Map<string, Partial<AgentToolCall>>();
  const context: TurnContext = {
    signal: new AbortController().signal, emitText: () => {},
    emitTool: (row) => void rows.set(row.id, { ...rows.get(row.id), ...row } as Partial<AgentToolCall>),
    async requestApproval(title, _details, _signal, subject, view) { asked.push({ title, subject, reason: view?.reason }); return decide(); },
    browser: { refused: new Set(), act: async (action) => { actions.push(action); return answers.shift() ?? assert.fail('One act too many'); }, allow: (url) => void allowed.push(url) },
  };
  return { context, actions, asked, allowed, rows: () => [...rows.values()].map(({ status, title }) => [status, title]) };
}
const done = (title: string, text = 'text'): BrowseResult => ({ kind: 'done', slot: 'browser', title, text });
const call = (name: Parameters<typeof callBrowserTool>[0], args: unknown, context: TurnContext) => callBrowserTool(name, args, 'Codex', context, context.signal);

test('a new site is asked about once and then opened', async () => {
  const used = turn([{ kind: 'blocked', url: 'https://example.com/', acted: false }, done('Opened example.com')]);
  assert.deepEqual(await call('browser_open', { url: 'example.com' }, used.context), { text: 'text', image: undefined });
  assert.deepEqual(used.actions.map(({ type }) => type), ['open', 'open']);
  assert.deepEqual(used.asked.map(({ title, subject }) => [title, subject]), [['Use example.com?', 'site']]);
  assert.match(used.asked[0]!.reason!, /^Codex can read, click and type/);
  assert.deepEqual(used.allowed, ['https://example.com/']);
  assert.deepEqual(used.rows(), [['completed', 'Opened example.com']]);
});

test('a click that led to another site is not made twice', async () => {
  const used = turn([{ kind: 'blocked', url: 'https://pay.test/', slot: 'browser', acted: true }, done('Read the page')]);
  await call('browser_click', { ref: 'e1' }, used.context);
  assert.deepEqual(used.actions.map(({ type }) => type), ['click', 'read']);
  assert.deepEqual(used.rows(), [['completed', 'Went to pay.test']]);
});

test('a refused site is not used or remembered', async () => {
  const blocked: BrowseResult = { kind: 'blocked', url: 'https://example.com/', acted: false };
  const used = turn([blocked, blocked], () => 'denied');
  assert.match((await call('browser_open', { url: 'https://example.com' }, used.context)).error!, /did not allow example\.com/);
  assert.deepEqual(used.allowed, []);
  assert.deepEqual(used.rows(), [['failed', 'Not allowed to use example.com']]);
  assert.match((await call('browser_open', { url: 'https://example.com' }, used.context)).error!, /did not allow/);
  assert.equal(used.asked.length, 1, 'Trying again does not ask again');
});

test('wrong input never reaches a page', async () => {
  const used = turn([]);
  for (const [name, args] of [['browser_open', { url: 'file:///etc/passwd' }], ['browser_click', { ref: 'x");alert(1)//' }], ['browser_scroll', { to: 'left' }], ['browser_read', { more: true }]] as const) {
    assert.ok((await call(name, args, used.context)).error, name);
  }
  assert.deepEqual(used.rows(), []);
});

test('browser tools are offered only with a window, take turns and return pictures', async (context) => {
  const lifetime = new AbortController();
  let window = true;
  const mcp = await startAgentMcp({ list: () => [], invoke: async () => assert.fail(), browser: () => window }, lifetime.signal, 'Codex');
  context.after(() => lifetime.abort());
  assert.ok(mcp && 'url' in mcp.configuration);
  const { url, headers } = mcp.configuration;
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  context.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: Object.fromEntries(headers.map(({ name, value }) => [name, value])) } }));
  const names = async () => (await client.listTools()).tools.map(({ name }) => name);
  assert.deepEqual(await names(), ['show_html', 'yokai_docs', ...browserTools.map(({ name }) => name)]);
  window = false;
  assert.deepEqual(await names(), ['show_html', 'yokai_docs']);

  let running = 0;
  const end = mcp.beginTurn({ ...turn([]).context, signal: lifetime.signal, browser: { refused: new Set(), allow: () => {}, async act() {
    assert.equal(++running, 1, 'One at a time');
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    running--;
    return { ...done('Took a picture of the page'), image: { data: 'aGk=', mimeType: 'image/jpeg' } } as BrowseResult;
  } } });
  const results = await Promise.all([1, 2, 3].map(() => client.callTool({ name: 'browser_picture', arguments: {} })));
  for (const result of results) assert.deepEqual(result.content, [{ type: 'text', text: 'text' }, { type: 'image', data: 'aGk=', mimeType: 'image/jpeg' }]);
  end();
});

test('the briefing names the browser only for an agent that has it', () => {
  assert.doesNotMatch(yokaiContext({ agent: 'Codex', visuals: true }), /browser_/);
  assert.match(yokaiContext({ agent: 'Codex', visuals: true, browser: true }), /browser_open/);
});
