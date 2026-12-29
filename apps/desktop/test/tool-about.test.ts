import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentToolCall } from '@yokai/workbench-contract';
import { codexEvents } from '../src/agents/codex-events';
import { about, aboutPath, aboutTool, describeCall } from '../src/agents/tool-about';

const call = (more: Partial<AgentToolCall>): AgentToolCall => ({ id: 'a', title: 'Call', status: 'completed', ...more });
const roots = ['/work/app', '/work/docs'];

test('a file is named with its folder in the project, whichever agent reported it', () => {
  const place = (path: string) => describeCall(call({ kind: 'read', paths: [{ path }] }), roots).about;
  assert.deepEqual(place('/work/app/src/a.ts'), { action: 'read', subject: 'a.ts', place: 'src' });
  assert.deepEqual(place('/work/app/a.ts'), { action: 'read', subject: 'a.ts' });
  assert.deepEqual(place('src/a.ts'), { action: 'read', subject: 'a.ts', place: 'src' });
  assert.deepEqual(place('/work/docs/a.md'), { action: 'read', subject: 'a.md', place: 'docs' });
  assert.deepEqual(place('/usr/local/lib/node/x.js'), { action: 'read', subject: 'x.js', place: 'lib/node' });
  // Described again with each update, it stays the same.
  const once = describeCall(call({ about: about('search', 'x', { place: '/work/app/src' }) }), roots);
  assert.deepEqual(describeCall(once, roots).about, { action: 'search', subject: 'x', place: 'src' });
  assert.equal(describeCall(call({ about: aboutPath('list', '.') }), roots).about?.subject, 'app');
  assert.equal(describeCall(call({ title: 'Odd' }), roots).about, undefined);
});

test('a command ends with its last line, and a failure with its reason', () => {
  const result = (more: Partial<AgentToolCall>) => describeCall(call({ kind: 'execute', command: 'pnpm test', ...more }), roots).result;
  assert.equal(result({ terminalOutput: 'running\n\u001b[32m24 passed\u001b[0m\n\n' }), '24 passed');
  assert.equal(result({ terminalOutput: 'No output' }), undefined);
  assert.equal(result({ status: 'in_progress', terminalOutput: 'running' }), undefined);
  assert.equal(result({ status: 'failed', terminalOutput: 'Error: spawn pnpm ENOENT\nDone in 2s\nExit code 1' }), 'Error: spawn pnpm ENOENT');
  assert.equal(result({ status: 'failed', terminalOutput: 'Exit code 1' }), 'Exit code 1');
  assert.equal(describeCall(call({ status: 'failed', output: '<tool_use_error>File not read yet.</tool_use_error>' }), roots).result, 'File not read yet.');
  assert.equal(describeCall(call({ status: 'failed', output: '{"error":1}' }), roots).result, undefined);
  assert.equal(result({ terminalOutput: 'x'.repeat(5000) })?.length, 120);
});

test('a tool is named with its server and never with a secret', () => {
  assert.deepEqual(aboutTool('linear', 'getIssue', { accessToken: 'abc', id: 'ENG-1' }), { action: 'tool', subject: 'Get issue', place: 'Linear', argument: 'ENG-1' });
  assert.deepEqual(aboutTool('yokai', 'yokai_docs', { query: 'pair' }), { action: 'tool', subject: 'Yokai docs', argument: 'pair' });
  assert.deepEqual(aboutTool('yokai', 'show_html', { title: 'Chart' }), { action: 'page', subject: 'Chart' });
});

test('Codex says what a command only looked at, a deleted file and a server tool', () => {
  const calls: Partial<AgentToolCall>[] = [];
  const context = { signal: new AbortController().signal, emitText() {}, requestApproval: async () => 'denied' as const, emitTool: (update: Partial<AgentToolCall>) => { calls.push(update); } };
  const { notify } = codexEvents(context, {} as never);
  const say = (item: object) => { notify('item/started', { item: { id: String(calls.length), status: 'inProgress', ...item } }, 'main', 'main'); return calls.at(-1)?.about; };
  const command = (...commandActions: object[]) => say({ type: 'commandExecution', command: 'sed a && rg b', commandActions });
  const read = (path: string) => ({ type: 'read', path });
  assert.deepEqual(command(read('/w/src/a.ts')), { action: 'read', subject: 'a.ts', place: '/w/src' });
  assert.deepEqual(command(read('/w/a.ts'), read('/w/b.ts')), { action: 'read', subject: 'a.ts', place: '/w' });
  assert.deepEqual(calls.at(-1)?.paths, [{ path: '/w/a.ts' }, { path: '/w/b.ts' }]);
  assert.deepEqual(command({ type: 'search', query: 'b', path: 'src' }), { action: 'search', subject: 'b', place: 'src' });
  assert.deepEqual(command(read('/w/a.ts'), { type: 'unknown' }), { action: 'run', subject: 'sed a && rg b' });
  assert.deepEqual(say({ type: 'fileChange', changes: [{ path: '/w/a.ts', kind: { type: 'delete' }, diff: 'x' }] }), { action: 'delete', subject: 'a.ts', place: '/w' });
  assert.deepEqual(say({ type: 'mcpToolCall', server: 'jira', tool: 'get_issue', arguments: { key: 'A-1' } }), { action: 'tool', subject: 'Get issue', place: 'Jira', argument: 'A-1' });
  assert.deepEqual(say({ type: 'webSearch', query: 'mkdtemp' }), { action: 'web', subject: 'mkdtemp' });
});
