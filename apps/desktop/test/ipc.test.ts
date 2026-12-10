import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { receive } from '../src/main/ipc';
import { workbenchOrigin, workbenchUrl } from '../src/config/constants';
import type { IpcHandlers } from '../src/main/ipc';
import { agentLimits, YokaiError } from '@yokai/workbench-contract';

const validSender = { matchesWindow: true, isMainFrame: true, origin: workbenchOrigin, url: workbenchUrl };
const tool = { id: 'example.hello.echo', requestId: randomUUID(), input: { text: 'hello' } };

function handler(tool: IpcHandlers['tool']): IpcHandlers {
  return {
    getSettings: async () => assert.fail('Unexpected settings operation'),
    pickAgentExecutable: async () => assert.fail('Unexpected settings operation'),
    resetAgentExecutable: async () => assert.fail('Unexpected settings operation'),
    saveLocalProvider: async () => assert.fail('Unexpected settings operation'),
    restartToApplySettings: async () => assert.fail('Unexpected settings operation'),
    agentSnapshot: async () => ({ revision: 0, sessions: [], cursorAvailable: false, codexAvailable: false, claudeAvailable: false }),
    searchConversations: async () => assert.fail('Unexpected conversation search'),
    listCursorModels: async () => assert.fail('Unexpected model catalog request'),
    listAcpModels: async () => assert.fail('Unexpected model catalog request'),
    listProjects: async () => [],
    listProjectSkills: async () => ({ skills: [], limited: false }),
    readProjectSkill: async () => 'Skill instructions',
    pickProjectFolders: async () => null,
    addProject: async () => assert.fail('Unexpected project creation'),
    removeProject: async () => null,
    createAgentSession: async () => randomUUID(),
    resumeAgentSession: async () => assert.fail('Unexpected resume request'),
    sendAgentPrompt: async () => null,
    setAgentModel: async () => null,
    switchAgent: async () => assert.fail('Unexpected agent switch'),
    stopAgentTurn: async () => null,
    answerAgentApproval: async () => null,
    snapshot: async () => ({ revision: 0, extensions: [], commands: [], views: [], tools: [] }),
    addFolder: async () => null,
    addExample: async () => null,
    setEnabled: async () => null,
    updateExtensionCredential: async () => null,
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

test('conversation search IPC accepts a bounded query with no additional fields', async () => {
  const handlers = handler(async () => null);
  for (const args of [{ query: ' ' }, { query: 'x'.repeat(161) }, { query: 'release', database: '/tmp/other' }]) {
    const result = await receive(handlers, 'searchConversations', validSender, args);
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
  handlers.searchConversations = async ({ query }) => {
    assert.equal(query, 'release');
    return [];
  };
  assert.deepEqual(await receive(handlers, 'searchConversations', validSender, { query: ' release ' }), { ok: true, value: [] });
});

test('agent IPC validates scenarios, prompt size and approval identity', async () => {
  const handlers = handler(async () => null);
  handlers.sendAgentPrompt = async () => assert.fail('Unexpected execution');
  handlers.answerAgentApproval = async () => assert.fail('Unexpected execution');
  const sessionId = randomUUID();
  for (const args of [
    { sessionId, prompt: 'hi', scenario: 'unknown' },
    { sessionId, prompt: 'a'.repeat(agentLimits.prompt + 1), scenario: 'reply' },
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
    await receive(handlers, 'createAgentSession', validSender, { provider: 'mock', firstPrompt: 'hello', modelId: 'fast' }),
    await receive(handlers, 'listCursorModels', validSender, { requestId: randomUUID(), executable: '/override' }),
    await receive(handlers, 'listAcpModels', validSender, { provider: 'claude', requestId: randomUUID(), cwd: '/unregistered' }),
    await receive(handlers, 'listAcpModels', validSender, { provider: 'mock', requestId: randomUUID() }),
    await receive(handlers, 'listAcpModels', validSender, { provider: 'claude', requestId: randomUUID(), projectId: '/unregistered' }),
    await receive(handlers, 'switchAgent', validSender, { sessionId: randomUUID(), provider: 'codex', cwd: '/unregistered' }),
    await receive(handlers, 'resumeAgentSession', validSender, { sessionId: randomUUID(), providerSessionId: 'external-session' }),
    await receive(handlers, 'switchAgent', validSender, { sessionId: randomUUID(), provider: 'mock', modelId: 'fast' }),
  ]) {
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
});

test('skill IPC accepts only project and folder IDs with a single skill name', async () => {
  const handlers = handler(async () => null);
  const args = { projectId: randomUUID(), requestId: randomUUID(), folderId: randomUUID(), name: 'release-notes' };
  for (const input of [
    { ...args, projectId: '/private/project' }, { ...args, folderId: '/private/project' }, { ...args, path: '/private/file' },
    { ...args, name: '../other' }, { ...args, name: 'other/SKILL.md' }, { ...args, name: 'other\\secret' },
  ]) {
    assert.deepEqual(await receive(handlers, 'readProjectSkill', validSender, input), {
      ok: false, error: { code: 'INVALID_REQUEST', message: 'Invalid workbench request' },
    });
  }
  assert.deepEqual(await receive(handlers, 'listProjectSkills', validSender, { projectId: args.projectId, requestId: args.requestId }), {
    ok: true, value: { skills: [], limited: false },
  });
  assert.deepEqual(await receive(handlers, 'readProjectSkill', validSender, args), { ok: true, value: 'Skill instructions' });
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

test('settings IPC rejects renderer-supplied executable paths and invalid local settings', async () => {
  const handlers = handler(async () => null);
  for (const reply of [
    await receive(handlers, 'pickAgentExecutable', validSender, { provider: 'cursor', path: '/tmp/executable' }),
    await receive(handlers, 'resetAgentExecutable', validSender, { provider: 'ollama' }),
    await receive(handlers, 'saveLocalProvider', validSender, { provider: 'ollama', host: 'example.com', port: 9867 }),
    await receive(handlers, 'saveLocalProvider', validSender, { provider: 'lmstudio', port: 65536 }),
    await receive(handlers, 'saveLocalProvider', validSender, { provider: 'ollama', model: 'invalid model' }),
    await receive(handlers, 'saveLocalProvider', validSender, { provider: 'ollama' }),
    await receive(handlers, 'restartToApplySettings', validSender, { args: [] }),
  ]) {
    assert.ok(!reply.ok);
    assert.equal(reply.error.code, 'INVALID_REQUEST');
  }
});

test('credential IPC accepts an extension ID and action alone', async () => {
  const handlers = handler(async () => null);
  let seen: unknown;
  handlers.updateExtensionCredential = async (args) => { seen = args; return 'saved'; };
  const args = { id: 'example.hello', action: 'set' } as const;
  for (const extra of [{ token: 'fake-token' }, { endpoint: 'https://example.invalid/' }, { id: 'not-an-id' }, { action: 'get' }]) {
    const result = await receive(handlers, 'updateExtensionCredential', validSender, { ...args, ...extra });
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
  assert.equal(seen, undefined);
  assert.deepEqual(await receive(handlers, 'updateExtensionCredential', validSender, args), { ok: true, value: 'saved' });
  assert.deepEqual(seen, args);
});
