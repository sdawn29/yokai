import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { receive } from '../src/main/ipc';
import { workbenchOrigin, workbenchUrl } from '../src/config/constants';
import type { IpcHandlers } from '../src/main/ipc';
import { YokaiError } from '@yokai/workbench-contract';

const validSender = { matchesWindow: true, isMainFrame: true, origin: workbenchOrigin, url: workbenchUrl };
const tool = { id: 'example.hello.echo', requestId: randomUUID(), input: { text: 'hello' } };

function handler(tool: IpcHandlers['tool']): IpcHandlers {
  return {
    agentSnapshot: async () => ({ revision: 0, sessions: [], cursorAvailable: false }),
    listProjects: async () => [],
    pickProjectFolders: async () => null,
    addProject: async () => assert.fail('Unexpected project creation'),
    removeProject: async () => null,
    createAgentSession: async () => randomUUID(),
    sendAgentPrompt: async () => null,
    stopAgentTurn: async () => null,
    answerAgentApproval: async () => null,
    snapshot: async () => ({ revision: 0, extensions: [], commands: [], views: [], tools: [] }),
    addFolder: async () => null,
    addExample: async () => null,
    setEnabled: async () => null,
    command: async () => ({ message: 'ok' }),
    view: async () => ({ blocks: [] }),
    cancel: async () => null,
    tool,
  };
}

test('IPC rejects other windows, subframes and disallowed origins or URLs', async () => {
  const handlers = handler(async () => assert.fail('Unexpected execution'));
  for (const fields of [
    { matchesWindow: false }, { isMainFrame: false },
    { origin: 'https://example.com' }, { url: 'yokai://workbench/other.html' },
    { url: workbenchUrl + '?unexpected=1#/tools' },
  ]) {
    const result = await receive(handlers, 'tool', { ...validSender, ...fields }, tool);
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'FORBIDDEN');
  }
});

test('agent IPC validates scenarios, prompt size and approval identity', async () => {
  const handlers = handler(async () => null);
  handlers.sendAgentPrompt = async () => assert.fail('Unexpected execution');
  handlers.answerAgentApproval = async () => assert.fail('Unexpected execution');
  const sessionId = randomUUID();
  for (const args of [
    { sessionId, prompt: 'hi', scenario: 'unknown' },
    { sessionId, prompt: 'a'.repeat(501), scenario: 'reply' },
    { sessionId, prompt: '   ', scenario: 'reply' },
  ]) {
    const reply = await receive(handlers, 'sendAgentPrompt', validSender, args);
    assert.ok(!reply.ok);
    assert.equal(reply.error.code, 'INVALID_REQUEST');
  }
  const reply = await receive(handlers, 'answerAgentApproval', validSender, { sessionId, approve: true });
  assert.ok(!reply.ok);
  assert.equal(reply.error.code, 'INVALID_REQUEST');
});

test('project and scoped session IPC accepts IDs rather than renderer-supplied folders', async () => {
  const handlers = handler(async () => null);
  handlers.pickProjectFolders = async () => assert.fail('Unexpected folder request');
  handlers.createAgentSession = async () => assert.fail('Unexpected session creation');
  const folderId = randomUUID();
  for (const result of [
    await receive(handlers, 'addProject', validSender, { path: '/unregistered' }),
    await receive(handlers, 'addProject', validSender, { name: 'Project', folderIds: ['/unregistered'] }),
    await receive(handlers, 'addProject', validSender, { name: '   ', folderIds: [folderId] }),
    await receive(handlers, 'addProject', validSender, { name: 'Project', folderIds: [folderId, folderId] }),
    await receive(handlers, 'addProject', validSender, { name: 'Project', folderIds: [] }),
    await receive(handlers, 'pickProjectFolders', validSender, { retainedIds: ['/unregistered'] }),
    await receive(handlers, 'createAgentSession', validSender, { provider: 'cursor', projectId: '/unregistered' }),
    await receive(handlers, 'createAgentSession', validSender, { provider: 'cursor', cwd: '/unregistered' }),
    await receive(handlers, 'createAgentSession', validSender, { provider: 'cursor', folderId }),
  ]) {
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
});

test('IPC rejects unexpected, invalid, deep and oversized payloads before dispatch', async () => {
  const handlers = handler(async () => assert.fail('Unexpected execution'));
  let deep: unknown = '';
  for (let index = 0; index < 40; index++) deep = [deep];
  for (const args of [undefined, { ...tool, extra: true }, { ...tool, requestId: 'invalid' },
    { ...tool, input: deep }, { ...tool, input: 'a'.repeat(65_537) }, { ...tool, input: new Date() }]) {
    const result = await receive(handlers, 'tool', validSender, args);
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
});

test('IPC dispatch preserves validated arguments and structured errors', async () => {
  const handlers = handler(async (args) => {
    assert.deepEqual(args, tool);
    return args.input;
  });
  assert.deepEqual(await receive(handlers, 'tool', validSender, tool), { ok: true, value: tool.input });
  handlers.tool = async () => { throw new YokaiError('INVALID_INPUT', 'Schema mismatch'); };
  assert.deepEqual(await receive(handlers, 'tool', validSender, tool), {
    ok: false, error: { code: 'INVALID_INPUT', message: 'Schema mismatch' },
  });
});

test('IPC accepts hash navigation within the trusted workbench document', async () => {
  const result = await receive(handler(async () => null), 'snapshot', {
    ...validSender, url: workbenchUrl + '#/views/example.hello.panel',
  }, undefined);
  assert.ok(result.ok);
});
