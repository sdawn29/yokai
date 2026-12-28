import { once } from 'node:events';
import { guardedFetch, oauth } from '../src/service/mcp-auth';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { mcpConfig, mcpVariables, resolveMcpValue } from '@yokai/workbench-contract';
import { startAgentMcp } from '../src/agents/agent-mcp';
import { agentToolLimits } from '../src/config/constants';
import { callAgentTool, toolOptions } from '../src/agents/agent-tools';
import { health, sessionRegistry, revoke } from '../src/service/mcp-client';
import { selection } from '../src/service/mcp';
import { candidates } from '../src/service/mcp-discovery';
import { loginPath, useLoginShell } from '../src/service/login-path';

const fixture = `
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (id == null) return;
  const result = method === 'initialize'
    ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } }
    : method === 'tools/list' ? { tools: Array.from({length:100}, (_, i) => ({
      name:'echo_'+i, inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text']}
    })) } : { content: [{ type: 'text', text: params.name + ' ' + params.arguments.text }] };
  console.log(JSON.stringify({ jsonrpc:'2.0', id, result }));
});`;
const sample = () => ({ id: randomUUID(), revision: randomUUID(), name: 'sample', enabled: true,
  transport: { command: process.execPath, args: ['-e', fixture] } });

test('MCP configuration rejects plaintext headers and imported arguments', () => {
  assert.equal(mcpConfig.safeParse({ name: 'example', transport: { url: 'https://example.invalid', headers: { Authorization: 'literal' } } }).success, false);
  assert.deepEqual(candidates('{"mcpServers":{"example":{"command":"fixture","args":["secret"],"env":{"A":"value"}}}}', false),
    [{ name: 'example', transport: { command: 'fixture' } }]);
  assert.deepEqual(candidates('[mcp_servers.sample]\nurl = "https://example.invalid"', true),
    [{ name: 'sample', transport: { url: 'https://example.invalid' } }]);
});

test('MCP local programs are found on the login shell PATH', { skip: process.platform === 'win32' }, async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-path-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await symlink(process.execPath, path.join(folder, 'fixture-server'));
  // Stands in for a shell whose profile adds a folder, prints a greeting and leaves something running.
  const shell = async (name: string, body: string) => {
    const file = path.join(folder, name);
    await writeFile(file, '#!/bin/sh\n' + body + '\n');
    await chmod(file, 0o755);
    return { SHELL: file, PATH: '/usr/bin:/bin' };
  };
  const env = await shell('shell', `echo welcome; sleep 30 & PATH="${folder}:relative:$PATH"; export PATH; eval "$2"`);
  assert.equal(await loginPath(env), folder + ':/usr/bin:/bin');
  assert.equal(await loginPath(await shell('broken', 'exit 1')), '/usr/bin:/bin');
  assert.equal(await loginPath(await shell('slow', 'sleep 30'), 100), '/usr/bin:/bin');
  assert.equal(await loginPath({ SHELL: path.join(folder, 'missing'), PATH: '/bin' }), '/bin');

  useLoginShell(env);
  t.after(() => useLoginShell(undefined));
  const record = { ...sample(), transport: { command: 'fixture-server', args: ['-e', fixture] } };
  const registry = sessionRegistry(() => [record], {});
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  await registry.prepare?.(lifetime.signal);
  assert.equal(registry.list().length, 100);
});

test('MCP servers that refuse a browser sign-in are reported, and ones set up with headers are not', async t => {
  const { createServer } = await import('node:http');
  const server = createServer((_, response) => { response.writeHead(401).end(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`;
  const open = { ...sample(), transport: { url } };
  const keyed = { ...sample(), transport: { url, headers: { 'X-Plain': 'value' } } };
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  await sessionRegistry(() => [open, keyed], {}).prepare?.(lifetime.signal);
  assert.equal(health.get(open.id)?.signIn, true);
  assert.equal(health.get(keyed.id)?.signIn, undefined);
  revoke(open.id);
  assert.equal(health.get(open.id), undefined);
});

test('MCP project replacement and thread switches never bypass a machine disable', () => {
  const global = sample();
  const project = randomUUID(), thread = randomUUID();
  const replacement = { ...sample(), project };
  const state = { version: 1 as const, servers: [global, replacement], overrides: {
    ['project:' + project + ':' + replacement.id]: false, ['thread:' + thread + ':' + replacement.id]: true,
  } };
  assert.deepEqual(selection(state, {}).map(r => r.id), [global.id]);
  assert.equal(selection(state, { project })[0]?.effective, false);
  assert.equal(selection(state, { project, thread })[0]?.effective, true);
  replacement.enabled = false;
  assert.equal(selection(state, { project, thread })[0]?.effective, false);
});

test('MCP stdio search, approval, invocation and revocation with 100 tools', async t => {
  const record = sample();
  const registry = sessionRegistry(() => [record], {});
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const signal = lifetime.signal;
  await registry.prepare?.(signal);
  assert.equal(registry.list().length, 100);
  const [search, call] = toolOptions(registry);
  const context = { signal, emitText() {}, requestApproval: async () => 'approved' as const };
  const found = await callAgentTool(search, { query: 'echo_99' }, registry, context, signal);
  assert.match(found.text ?? '', /echo_99/);
  const args = { id: registry.list()[99]!.id, input: { text: 'yes' } };
  const denied = await callAgentTool(call, args, registry, { ...context, requestApproval: async () => 'denied' }, signal);
  assert.match(denied.error ?? '', /denied/);
  const result = await callAgentTool(call, args, registry, context, signal);
  assert.match(result.text ?? '', /echo_99 yes/);
  await assert.rejects(callAgentTool(call, args, registry, { ...context, requestApproval: async (_, __, pending) => {
    revoke(record.id);
    assert.equal(pending?.aborted, true);
    return 'approved';
  } }, signal), { name: 'AbortError' });
  assert.deepEqual(registry.list(), []);
});

test('Streamable HTTP negotiates with a local fixture, pages tools and sends arguments once', async t => {
  const { createServer } = await import('node:http');
  const calls: unknown[] = [];
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST') return void response.writeHead(405).end();
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { id, method, params } = JSON.parse(Buffer.concat(chunks).toString());
    if (id === undefined) return void response.writeHead(202).end();
    if (method === 'tools/call') calls.push(params);
    const result = method === 'initialize'
      ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } }
      : method === 'tools/list' ? {
        tools: [{ name: params?.cursor ? 'last' : 'first', inputSchema: { type: 'object' } }],
        ...(!params?.cursor && { nextCursor: 'next' }),
      } : { content: [{ type: 'text', text: 'from HTTP' }] };
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
  });
  const controller = new AbortController();
  t.after(() => { controller.abort(); server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const bound = server.address();
  assert.ok(bound && typeof bound !== 'string');
  const record = { ...sample(), transport: { url: 'http://127.0.0.1:' + bound.port + '/mcp' } };
  const registry = sessionRegistry(() => [record], {});
  await registry.prepare?.(controller.signal);
  const tools = registry.list();
  assert.equal(tools.length, 2);
  const result = await registry.invoke(tools[1]!.id, { text: 'hello' }, controller.signal);
  assert.deepEqual(result, [{ type: 'text', text: 'from HTTP' }]);
  assert.deepEqual(calls, [{ name: 'last', arguments: { text: 'hello' } }]);
});

test('OAuth state is isolated by server and cleared on sign out', async () => {
  const saved = new Map<string, string>();
  const store = {
    async read(key: string) { return saved.get(key) ?? null; },
    async save(key: string, value: string) { saved.set(key, value); },
    async remove(key: string) { saved.delete(key); },
  };
  const signal = new AbortController().signal;
  const a = oauth('server-a', signal, undefined, store);
  const b = oauth('server-b', signal, undefined, store);
  await a.saveTokens({ access_token: 'fixture-token', token_type: 'Bearer', issuer: 'https://auth.example.invalid' });
  assert.equal((await a.tokens())?.access_token, 'fixture-token');
  assert.equal(await b.tokens(), undefined);
  await a.invalidateCredentials?.('all');
  assert.equal(await a.tokens(), undefined);
});

test('cached metadata defers startup, scopes revocation and rechecks the schema before calling', async t => {
  const record = sample();
  const scope = { project: randomUUID(), thread: randomUUID() };
  const first = sessionRegistry(() => [record], scope);
  const start = new AbortController();
  t.after(() => start.abort());
  await first.prepare?.(start.signal);
  const tool = first.list()[0]!;
  assert.ok(tool);
  start.abort();
  const other = sessionRegistry(() => [record], { ...scope, thread: randomUUID() });
  const next = new AbortController();
  t.after(() => next.abort());
  // Simulate a server upgrade between the cached discovery and the next process.
  record.transport.args[1] = fixture.replace("text:{type:'string'}", "text:{type:'number'}");
  await other.prepare?.(next.signal);
  assert.equal(other.list()[0]?.id, tool.id);
  revoke(record.id, scope);
  assert.equal(other.list().length, 100);
  await assert.rejects(other.invoke(tool.id, { text: 'stale' }, next.signal), /Server changed/);
  assert.notEqual(other.list()[0]?.id, tool.id);
});

test('pre-registered OAuth client uses only its own secret and issuer', async () => {
  const registered = { clientId: 'fixture', clientSecret: '${CLIENT_SECRET}', issuer: 'https://auth.example.invalid' };
  const provider = oauth('local', new AbortController().signal, undefined, {
    async read(name) { assert.equal(name, 'local:var:CLIENT_SECRET'); return 'private-value'; },
    async save() { assert.fail(); }, async remove() { assert.fail(); },
  }, registered);
  assert.deepEqual(await provider.clientInformation(), {
    client_id: 'fixture', client_secret: 'private-value', issuer: registered.issuer,
  });
});

/** Its list changes when `grow` is called, and with `early` also right after it connects. */
const lively = `
const early = process.argv[1] === 'early';
const names = ['ok', 'grow', 'fail', 'long', 'picture', 'exit'];
const send = message => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }));
const changed = () => send({ method: 'notifications/tools/list_changed' });
const text = value => ({ content: [{ type: 'text', text: value }] });
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (method === 'notifications/initialized' && early) { names.push('late'); changed(); }
  if (id == null) return;
  if (method === 'initialize') return send({ id, result: { protocolVersion: params.protocolVersion,
    capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'lively', version: '1' } } });
  if (method === 'tools/list') return send({ id, result: { tools: names.map(name => ({ name, inputSchema: { type: 'object' } })) } });
  if (params.name === 'exit') process.exit(1);
  if (params.name === 'grow') { names.push('grown'); changed(); }
  send({ id, result: params.name === 'fail' ? { isError: true, ...text('Repository acme/x not found') }
    : params.name === 'long' ? text('x'.repeat(40000))
    : params.name === 'picture' ? { content: [{ type: 'image', data: 'aGk=', mimeType: 'image/png' }] } : text('fine') });
});`;
const livelyRecord = (...args: string[]) => ({ ...sample(), transport: { command: process.execPath, args: ['-e', lively, ...args] } });
const named = (registry: ReturnType<typeof sessionRegistry>, name: string) => registry.list().find(({ title }) => title.endsWith('/ ' + name))!;

test('a changed tool list keeps every session, its connection and the call in progress', async t => {
  const record = livelyRecord();
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const first = sessionRegistry(() => [record], { thread: randomUUID() });
  const second = sessionRegistry(() => [record], { thread: randomUUID() });
  await first.prepare?.(lifetime.signal);
  await second.prepare?.(lifetime.signal);
  const ok = named(first, 'ok');
  assert.deepEqual(await first.invoke(named(first, 'grow').id, {}, lifetime.signal), [{ type: 'text', text: 'fine' }]);
  await first.prepare?.(lifetime.signal);
  assert.ok(named(first, 'grown'));
  assert.equal(named(first, 'ok').id, ok.id);
  assert.equal(second.list().length, 6);
  assert.deepEqual(await second.invoke(ok.id, {}, lifetime.signal), [{ type: 'text', text: 'fine' }]);

  const early = livelyRecord('early');
  const third = sessionRegistry(() => [early], {});
  await third.prepare?.(lifetime.signal);
  assert.ok(named(third, 'ok'));
  await third.invoke(named(third, 'ok').id, {}, lifetime.signal);
  await third.prepare?.(lifetime.signal);
  assert.ok(named(third, 'late'));
});

test('an agent reads why a call failed, and a call that ran is never reported as failed for its length', async t => {
  const record = livelyRecord();
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const { signal } = lifetime;
  const registry = sessionRegistry(() => [record], {});
  await registry.prepare?.(signal);
  const statuses: unknown[] = [];
  const context = { signal, emitText() {}, emitTool: ({ status }: { status?: string }) => { statuses.push(status); }, requestApproval: async () => 'approved' as const };
  const call = (name: string) => callAgentTool(toolOptions(registry).find(({ tool }) => tool.title.endsWith('/ ' + name)), {}, registry, context, signal);
  assert.match((await call('fail')).error ?? '', /Repository acme\/x not found/);
  assert.deepEqual(statuses.splice(0), ['in_progress', 'failed']);
  const long = await call('long');
  assert.equal(long.error, undefined);
  assert.match(long.text ?? '', /^The call succeeded\..*Do not repeat/);
  assert.ok(Buffer.byteLength(long.text ?? '') < agentToolLimits.toolResultBytes + 200);
  assert.deepEqual(statuses.splice(0), ['in_progress', 'completed']);
  assert.doesNotMatch((await call('picture')).text ?? '', /aGk=/);
  assert.match((await call('exit')).error ?? '', /may still have taken effect/);
});

test('calls made at once ask one at a time and then all run, and a long response has room for them', async t => {
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const record = livelyRecord();
  const endpoint = await startAgentMcp(sessionRegistry(() => [record], {}), lifetime.signal, 'Codex');
  assert.ok('url' in endpoint.configuration);
  const { url, headers } = endpoint.configuration;
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: Object.fromEntries(headers.map(({ name, value }) => [name, value])) } }));
  const name = (await client.listTools()).tools.find(({ title }) => title?.endsWith('/ ok'))!.name;
  let asking = 0, asked = 0;
  const end = endpoint.beginTurn({ signal: lifetime.signal, emitText() {}, async requestApproval() {
    assert.equal(++asking, 1, 'One question at a time');
    await new Promise(resolve => { setTimeout(resolve, 5); });
    asking--;
    return ++asked === 2 ? 'denied' : 'approved';
  } });
  const results = await Promise.all(Array.from({ length: 10 }, () => client.callTool({ name, arguments: {} })));
  assert.equal(results.filter(({ isError }) => isError).length, 1);
  assert.equal(asked, 10);
  end();
});

test('a session refreshes an expired sign-in, never registers a client and keeps a token another session saved', async t => {
  const { createServer } = await import('node:http');
  const grants: (string | null)[] = [];
  let origin = '', registrations = 0, accepted = 'first';
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    const reply = (status: number, value: unknown, more = {}) =>
      void response.writeHead(status, { 'Content-Type': 'application/json', ...more }).end(JSON.stringify(value));
    if (request.url?.includes('oauth-protected-resource')) return reply(200, { resource: origin + '/mcp', authorization_servers: [origin] });
    if (request.url?.includes('.well-known')) return reply(200, { issuer: origin, authorization_endpoint: origin + '/authorize', token_endpoint: origin + '/token',
      registration_endpoint: origin + '/register', response_types_supported: ['code'], code_challenge_methods_supported: ['S256'] });
    if (request.url === '/register') { registrations++; return reply(400, { error: 'invalid_client_metadata' }); }
    if (request.url === '/token') {
      const form = new URLSearchParams(body);
      grants.push(form.get('grant_type'));
      return form.get('refresh_token') === accepted ? reply(200, { access_token: 'new', token_type: 'Bearer' }) : reply(400, { error: 'invalid_grant' });
    }
    if (request.headers.authorization !== 'Bearer new') {
      return reply(401, {}, { 'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"` });
    }
    if (request.method !== 'POST') return void response.writeHead(405).end();
    const { id, params } = JSON.parse(body);
    if (id === undefined) return void response.writeHead(202).end();
    reply(200, { jsonrpc: '2.0', id, result: { protocolVersion: params.protocolVersion, capabilities: {}, serverInfo: { name: 'fixture', version: '1' } } });
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const bound = server.address();
  assert.ok(bound && typeof bound !== 'string');
  origin = 'http://127.0.0.1:' + bound.port;
  const token = (refresh: string) => JSON.stringify({ access_token: 'old', token_type: 'Bearer', refresh_token: refresh, issuer: origin });
  const saved = new Map<string, string>();
  const store = {
    async read(key: string) { return saved.get(key) ?? null; },
    async save(key: string, value: string) { saved.set(key, value); },
    async remove(key: string) { saved.delete(key); },
  };
  const { signal } = new AbortController();
  async function connect() {
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        authProvider: oauth('server', signal, undefined, store), fetch: guardedFetch(origin + '/mcp', signal),
      }));
    } finally { await client.close(); }
  }
  // Nothing saved: the person has to sign in, and no client is registered behind their back.
  await assert.rejects(connect());
  assert.equal(registrations, 0);
  saved.set('server:client', JSON.stringify({ client_id: 'fixture', redirect_uris: ['http://127.0.0.1/callback'], issuer: origin }));
  saved.set('server:tokens', token('first'));
  await connect();
  assert.deepEqual(grants, ['refresh_token']);
  assert.match(saved.get('server:tokens') ?? '', /"access_token":"new"/);

  const session = oauth('server', signal, undefined, store);
  saved.set('server:tokens', token('used'));
  await session.tokens();
  saved.set('server:tokens', token('second'));
  await session.invalidateCredentials?.('tokens');
  assert.equal(saved.get('server:tokens'), token('second'));
  accepted = 'other';
  await assert.rejects(connect());
  assert.equal(saved.has('server:tokens'), false);
});

test('configuration from a server\'s own documentation is accepted, and credentials in it are not', () => {
  const accepts = (transport: object) => mcpConfig.safeParse({ name: 'example', transport }).success;
  for (const transport of [
    { type: 'http', url: 'https://example.invalid/mcp' },
    { type: 'stdio', command: 'npx', args: ['-y', 'server'], env: { LOG_LEVEL: 'info', API_KEY: '${API_KEY}' } },
    { command: 'server', env: { REGION: '${REGION:-eu}', DATABASE: 'postgres://app:${DB_PASSWORD}@db.invalid/app' } },
    { url: 'http://localhost:3000/mcp' },
    { url: 'https://example.invalid/mcp?project_ref=abc&read_only=true', headers: { 'X-Toolsets': 'repos', Authorization: 'Bearer ${TOKEN}' } },
  ]) assert.equal(accepts(transport), true, JSON.stringify(transport));
  for (const transport of [
    { type: 'sse', url: 'https://example.invalid/sse' },
    { command: 'server', env: { API_KEY: 'abc' } },
    { command: 'server', env: { API_KEY: '${API_KEY:-abc}' } },
    { command: 'server', env: { API_KEY: 'abc${API_KEY}' } },
    { command: 'server', env: { DATABASE: 'postgres://app:abc@db.invalid/app' } },
    { command: 'server', env: { REGION: '${not a name}' } },
    { url: 'https://example.invalid/mcp?apiKey=abc' },
    { url: 'http://example.invalid/mcp' },
    { url: 'https://example.invalid/mcp', headers: { 'X-Api-Key': 'abc' } },
  ]) assert.equal(accepts(transport), false, JSON.stringify(transport));

  assert.deepEqual(mcpVariables({ command: 'server', env: { A: '${ONE}-${env:TWO}', B: '${ONE:-x}', C: 'plain' } }), ['ONE', 'TWO']);
  const secrets = new Map([['ONE', '$& kept']]);
  assert.equal(resolveMcpValue('Bearer ${ONE}', secrets), 'Bearer $& kept');
  assert.equal(resolveMcpValue('${TWO:-fallback}', secrets), 'fallback');
  assert.throws(() => resolveMcpValue('${TWO}', secrets), /Missing secret/);
  // A plain value in an agent's own file may be private, so only references are offered for import.
  assert.deepEqual(candidates('{"mcpServers":{"example":{"command":"fixture","env":{"A":"value","B":"${B:-b}","C_TOKEN":"${C_TOKEN:-secret}"}}}}', false),
    [{ name: 'example', transport: { command: 'fixture', env: { B: '${B:-b}' } } }]);
});

const withApp = `
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (id == null) return;
  const tool = (name, ui) => ({ name, inputSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' }, ...(ui && { _meta: { ui } }) });
  const result = method === 'initialize'
    ? { protocolVersion: params.protocolVersion, capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'app', version: String(Boolean(params.capabilities.extensions?.['io.modelcontextprotocol/ui'])) } }
    : method === 'tools/list' ? { tools: [tool('show', { resourceUri: 'ui://app/page.html' }), tool('refresh', { visibility: ['app'] })] }
    : method === 'resources/read' ? { contents: [{ uri: params.uri, mimeType: 'text/html;profile=mcp-app', text: '<p>app</p>',
        _meta: { ui: { csp: { resourceDomains: ['https://*.example.org', 'http://plain.example.org', "https://a.example.org; script-src *", 'https://127.0.0.1', '*'],
          connectDomains: ['wss://live.example.org:443'] } } } }] }
    : { content: [{ type: 'text', text: 'shown' }] };
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
});`;

test('a tool with an MCP app brings its page to the reply, and tools for the page alone are not offered', async t => {
  const record = { ...sample(), transport: { command: process.execPath, args: ['-e', withApp] } };
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const registry = sessionRegistry(() => [record], {});
  await registry.prepare?.(lifetime.signal);
  assert.deepEqual(registry.list().map(({ title }) => title), ['sample / show']);
  // And an agent is offered it: a schema that does not compile drops the tool without a word.
  assert.deepEqual(toolOptions(registry).map(({ tool }) => tool.title), ['sample / show']);
  const pages: Parameters<NonNullable<Parameters<typeof registry.invoke>[3]>>[0][] = [];
  await registry.invoke(registry.list()[0]!.id, { at: 1 }, lifetime.signal, page => pages.push(page));
  const [page] = pages;
  assert.equal(page?.html, '<p>app</p>');
  assert.equal(page.title, 'sample / show');
  // Only encrypted, named origins are allowed, and nothing that would add to the policy.
  assert.deepEqual(page.app.csp, { connectDomains: ['wss://live.example.org:443'], resourceDomains: ['https://*.example.org'] });
  assert.deepEqual(JSON.parse(page.app.input), { at: 1 });
  assert.deepEqual(JSON.parse(page.app.result).content, [{ type: 'text', text: 'shown' }]);
});
