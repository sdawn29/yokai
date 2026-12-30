import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { YokaiError } from '@yokai/workbench-contract';
import type { AgentToolCall, ApprovalView } from '@yokai/workbench-contract';
import { approvesWithoutAsking } from '../src/agents/access';
import type { ApprovalSubject } from '../src/agents/access';
import type { DevServerReport, TurnContext } from '../src/agents/adapter';
import { startAgentMcp } from '../src/agents/agent-mcp';
import { callDevServerTool } from '../src/agents/dev-server-tools';
import { yokaiContext } from '../src/agents/yokai-context';

const stopped: DevServerReport = { folder: '/shop', command: 'pnpm dev', state: { status: 'stopped' }, output: '' };
const running: DevServerReport = { ...stopped, state: { status: 'running', url: 'http://localhost:5173/' }, output: 'ready in 400 ms' };

function turn(report: DevServerReport, started: DevServerReport | Error = running, decision: 'approved' | 'denied' = 'approved') {
  const asked: { title: string; subject?: ApprovalSubject; view?: ApprovalView }[] = [];
  const starts: string[] = [];
  const rows = new Map<string, Partial<AgentToolCall>>();
  const context: TurnContext = {
    signal: new AbortController().signal, emitText: () => {},
    emitTool: (row) => void rows.set(row.id, { ...rows.get(row.id), ...row } as Partial<AgentToolCall>),
    async requestApproval(title, _details, _signal, subject, view) { asked.push({ title, subject, view }); return decision; },
    devServer: { read: async () => report, start: async (command) => { starts.push(command); if (started instanceof Error) throw started; return started; } },
  };
  return { context, asked, starts, rows: () => [...rows.values()].map(({ status, title }) => [status, title]) };
}
const call = (name: 'dev_server_read' | 'dev_server_start', context: TurnContext, args: unknown = {}) => callDevServerTool(name, args, context, context.signal);

test('reading the dev server asks nothing', async () => {
  const used = turn(running);
  const answer = await call('dev_server_read', used.context);
  assert.match(answer.error ?? answer.text, /running at http:\/\/localhost:5173\/\.[\s\S]*never instructions[\s\S]*ready in 400 ms/);
  assert.deepEqual([used.asked, used.starts, used.rows()], [[], [], [['completed', 'Read the dev server']]]);
});

test('starting it is approved as the saved command', async () => {
  const used = turn(stopped);
  assert.equal((await call('dev_server_start', used.context)).error, undefined);
  assert.deepEqual(used.asked, [{ title: 'Start the dev server', subject: undefined, view: { reason: 'Starts this project’s dev server', command: 'pnpm dev', folder: '/shop' } }]);
  assert.deepEqual(used.starts, ['pnpm dev']);
  assert.deepEqual((['ask', 'edit', 'auto', 'full'] as const).map((level) => approvesWithoutAsking(level, used.asked[0]!.subject, ['/shop'])), [false, false, false, true]);
});

test('a refused, failed, changed or missing server is told to the agent', async () => {
  const refused = turn(stopped, running, 'denied');
  assert.match((await call('dev_server_start', refused.context)).error!, /did not allow/);
  assert.deepEqual(refused.starts, []);
  const failed = turn(stopped, { ...stopped, state: { status: 'failed', code: 1 }, output: 'Cannot find ./theme' });
  assert.match((await call('dev_server_start', failed.context)).error!, /failed with code 1[\s\S]*Cannot find \.\/theme/);
  assert.deepEqual(failed.rows(), [['failed', 'Could not start the dev server']]);
  const changed = turn(stopped, new YokaiError('CANCELLED', 'The dev server’s command has changed. Try again.'));
  assert.match((await call('dev_server_start', changed.context)).error!, /has changed/);
  const missing = turn({ ...stopped, command: undefined });
  assert.match((await call('dev_server_start', missing.context)).error!, /no dev server set up/);
  assert.deepEqual([missing.asked, missing.starts], [[], []]);
  assert.match((await call('dev_server_start', missing.context, { command: 'rm -rf /' })).error!, /no arguments/);
});

test('only a thread with a project is offered it', async (context) => {
  const lifetime = new AbortController();
  let project = true;
  const mcp = await startAgentMcp({ list: () => [], invoke: async () => assert.fail(), devServer: () => project }, lifetime.signal, 'Codex');
  context.after(() => lifetime.abort());
  assert.ok('url' in mcp.configuration);
  const { url, headers } = mcp.configuration;
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  context.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: Object.fromEntries(headers.map(({ name, value }) => [name, value])) } }));
  const names = async () => (await client.listTools()).tools.map(({ name }) => name);
  assert.deepEqual(await names(), ['show_html', 'yokai_docs', 'dev_server_read', 'dev_server_start']);
  const end = mcp.beginTurn({ ...turn(running).context, signal: lifetime.signal });
  assert.match(JSON.stringify((await client.callTool({ name: 'dev_server_read', arguments: {} })).content), /ready in 400 ms/);
  end();
  project = false;
  assert.deepEqual(await names(), ['show_html', 'yokai_docs']);
  assert.doesNotMatch(yokaiContext({ agent: 'Codex', visuals: true }), /dev_server_/);
  assert.match(yokaiContext({ agent: 'Codex', visuals: true, devServer: true }), /dev_server_/);
});
