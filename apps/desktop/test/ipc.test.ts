import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fromWorkbench, relay } from '../src/main/ipc';
import { receive } from '../src/service/receive';
import { workbenchOrigin, workbenchUrl } from '../src/config/constants';
import type { IpcHandlers } from '../src/service/receive';
import { agentLimits, YokaiError } from '@yokai/workbench-contract';

const validSender = { matchesWindow: true, isMainFrame: true, origin: workbenchOrigin, url: workbenchUrl };
const press = { requestId: randomUUID(), request: { ref: { action: 'post' }, dialog: false, revision: 1, values: { note: 'hello' }, selected: {} } };

function handler(runPullRequestAction: IpcHandlers['runPullRequestAction']): IpcHandlers {
  return {
    mcp: async () => assert.fail('Unexpected MCP operation'),
    getPreferences: async () => assert.fail('Unexpected app operation'),
    setPreferences: async () => assert.fail('Unexpected app operation'),
    resetPreferences: async () => assert.fail('Unexpected app operation'),
    listTrustedFolders: async () => assert.fail('Unexpected app operation'),
    revokeTrustedFolder: async () => assert.fail('Unexpected app operation'),
    getAppInfo: async () => assert.fail('Unexpected app operation'),
    showFolder: async () => assert.fail('Unexpected app operation'),
    exportThreads: async () => assert.fail('Unexpected app operation'),
    deleteAllThreads: async () => assert.fail('Unexpected app operation'),
    copyDiagnostics: async () => assert.fail('Unexpected app operation'),
    testNotification: async () => assert.fail('Unexpected app operation'),
    getRemoteAccess: async () => assert.fail('Unexpected remote operation'),
    setRemoteAccess: async () => assert.fail('Unexpected remote operation'),
    startPairing: async () => assert.fail('Unexpected remote operation'),
    cancelPairing: async () => assert.fail('Unexpected remote operation'),
    removeDevice: async () => assert.fail('Unexpected remote operation'),
    listMachines: async () => assert.fail('Unexpected remote operation'),
    pairMachine: async () => assert.fail('Unexpected remote operation'),
    cancelMachinePairing: async () => assert.fail('Unexpected remote operation'),
    removeMachine: async () => assert.fail('Unexpected remote operation'),
    cloneToMachine: async () => assert.fail('Unexpected remote operation'),
    previewThreadMove: async () => assert.fail('Unexpected move'),
    exportThread: async () => assert.fail('Unexpected move'),
    importThread: async () => assert.fail('Unexpected move'),
    settleMovedThread: async () => assert.fail('Unexpected move'),
    moveThread: async () => assert.fail('Unexpected move'),
    setUpMachine: async () => assert.fail('Unexpected setup'),
    cancelMachineSetup: async () => assert.fail('Unexpected setup'),
    machineProject: async () => assert.fail('Unexpected remote operation'),
    cloneProject: async () => assert.fail('Unexpected remote operation'),
    listProjectRemotes: async () => assert.fail('Unexpected remote operation'),
    openInEditor: async () => assert.fail('Unexpected app operation'),
    listEditors: async () => assert.fail('Unexpected app operation'),
    updateAgentSession: async () => assert.fail('Unexpected app operation'),
    queueAgentPrompt: async () => assert.fail('Unexpected app operation'),
    getSettings: async () => assert.fail('Unexpected settings operation'),
    pickAgentExecutable: async () => assert.fail('Unexpected settings operation'),
    resetAgentExecutable: async () => assert.fail('Unexpected settings operation'),
    setExternalProviderEnabled: async () => assert.fail('Unexpected settings operation'),
    saveLocalProvider: async () => assert.fail('Unexpected settings operation'),
    getSetup: async () => assert.fail('Unexpected setup check'),
    installProvider: async () => assert.fail('Unexpected install'),
    signInProvider: async () => assert.fail('Unexpected sign-in'),
    installModel: async () => assert.fail('Unexpected download'),
    updateProviders: async () => assert.fail('Unexpected update'),
    cancelSetup: async () => assert.fail('Unexpected cancellation'),
    checkProviderUpdates: async () => assert.fail('Unexpected update check'),
    getProviderUpdates: async () => assert.fail('Unexpected update list'),
    copyInstallCommand: async () => assert.fail('Unexpected clipboard write'),
    openDownloadPage: async () => assert.fail('Unexpected external link'),
    agentSnapshot: async () => ({ revision: 0, sessions: [], grokAvailable: false, codexAvailable: false, claudeAvailable: false, cursorAvailable: false }),
    deleteAgentSession: async () => assert.fail('Unexpected thread deletion'),
    openTerminal: async () => assert.fail('Unexpected terminal start'),
    writeTerminal: async () => assert.fail('Unexpected terminal input'),
    resizeTerminal: async () => assert.fail('Unexpected terminal resize'),
    clearTerminal: async () => assert.fail('Unexpected terminal clear'),
    closeTerminal: async () => assert.fail('Unexpected terminal close'),
    readDevServer: async () => assert.fail('Unexpected dev server read'),
    readDevServerOutput: async () => assert.fail('Unexpected dev server output read'),
    startDevServer: async () => assert.fail('Unexpected dev server start'),
    stopDevServer: async () => assert.fail('Unexpected dev server stop'),
    searchConversations: async () => assert.fail('Unexpected conversation search'),
    copyReplyCode: async () => assert.fail('Unexpected clipboard write'),
    openReplyLink: async () => assert.fail('Unexpected external link'),
    readActivityFile: async () => assert.fail('Unexpected activity file read'),
    readTurnDetails: async () => assert.fail('Unexpected detail read'),
    readTurnImage: async () => assert.fail('Unexpected picture read'),
    readTurnVisual: async () => assert.fail('Unexpected page read'),
    readReplyImage: async () => assert.fail('Unexpected reply picture read'),
    fetchReplyImage: async () => assert.fail('Unexpected picture fetch'),
    setActivityDiffContext: async () => assert.fail('Unexpected diff context update'),
    setActivityDiffPosition: async () => assert.fail('Unexpected diff position update'),
    setActivityDisclosure: async () => assert.fail('Unexpected activity disclosure update'),
    listWorkspaceDirectory: async () => assert.fail('Unexpected workspace directory read'),
    readWorkspaceFile: async () => assert.fail('Unexpected workspace file read'),
    readWorkspaceChanges: async () => assert.fail('Unexpected workspace changes read'),
    searchWorkspaceFiles: async () => assert.fail('Unexpected file search'),
    readRepositories: async () => assert.fail('Unexpected Git read'),
    readGitBranches: async () => assert.fail('Unexpected Git read'),
    readGitHistory: async () => assert.fail('Unexpected Git read'),
    readGitCommit: async () => assert.fail('Unexpected Git read'),
    readGitSetup: async () => assert.fail('Unexpected Git read'),
    readGitAccounts: async () => assert.fail('Unexpected account read'),
    fetchInBackground: async () => assert.fail('Unexpected fetch'),
    runGitAction: async () => assert.fail('Unexpected Git action'),
    readThreadWorktree: async () => assert.fail('Unexpected worktree request'),
    removeWorktree: async () => assert.fail('Unexpected worktree request'),
    restoreWorktree: async () => assert.fail('Unexpected worktree request'),
    writeCommitMessage: async () => assert.fail('Unexpected commit message'),
    setWorkspaceFilesState: async () => assert.fail('Unexpected Files pane update'),
    cachedAgentModels: async () => assert.fail('Unexpected cached model catalog request'),
    listAgentCommands: async () => assert.fail('Unexpected command request'),
    listAgentModels: async () => assert.fail('Unexpected model catalog request'),
    previewAgentModel: async () => assert.fail('Unexpected model settings preview'),
    listProjects: async () => [],
    listProjectSkills: async () => ({ skills: [], limited: false }),
    readProjectSkill: async () => 'Skill instructions',
    pickProjectFolders: async () => null,
    addProject: async () => assert.fail('Unexpected project creation'),
    updateProject: async () => assert.fail('Unexpected project change'),
    removeProject: async () => null,
    createAgentSession: async () => randomUUID(),
    forkAgentSession: async () => assert.fail('Unexpected fork request'),
    resumeAgentSession: async () => assert.fail('Unexpected resume request'),
    sendAgentPrompt: async () => null,
    setAgentAccess: async () => null,
    setAgentModel: async () => null,
    switchAgent: async () => assert.fail('Unexpected agent switch'),
    previewUndo: async () => assert.fail('Unexpected undo preview'),
    undoTurns: async () => assert.fail('Unexpected undo'),
    redoTurns: async () => assert.fail('Unexpected redo'),
    stopAgentWork: async () => null,
    steerAgentTurn: async () => null,
    stopAgentTurn: async () => null,
    answerAgentApproval: async () => null,
    answerAgentQuestion: async () => null,
    readPullRequests: async () => ({ blocks: [], revision: 1 }),
    readOpenWork: async () => ({ serverFailed: false }),
    readFailedRequests: async () => [],
    cancel: async () => null,
    runPullRequestAction,
    readPullRequestLink: async () => null,
    showPullRequest: async () => false,
  };
}

test('Activity file IPC rejects supplied roots, line overrides, and malformed paths', async () => {
  const handlers = handler(async () => assert.fail('Unexpected execution'));
  const request = { sessionId: randomUUID(), turnId: randomUUID(), toolCallId: 'read-1', path: 'sample.txt', requestId: randomUUID() };
  for (const override of [{ roots: ['/'] }, { line: 2 }, { diffLine: 0 }, { diffLine: 121 }, { path: 'file\0.txt' }]) {
    const result = await receive(handlers, 'readActivityFile', { ...request, ...override });
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
});

test('IPC rejects other windows, subframes and disallowed origins or URLs', () => {
  assert.equal(fromWorkbench(validSender), true);
  for (const fields of [
    { matchesWindow: false }, { isMainFrame: false },
    { origin: 'https://example.com' }, { url: 'yokai://workbench/other.html' },
    { url: workbenchUrl + '?unexpected=1#/tools' },
    { origin: undefined }, { url: undefined },
  ]) assert.equal(fromWorkbench({ ...validSender, ...fields }), false, JSON.stringify(fields));
});

test('a call from another sender is refused before it is forwarded', async () => {
  let forwarded = 0;
  const forward = async () => { forwarded++; return { ok: true as const, value: 'done' }; };
  assert.deepEqual(await relay({ ...validSender, isMainFrame: false }, forward),
    { ok: false, error: { code: 'FORBIDDEN', message: 'IPC sender is not the Yokai workbench' } });
  assert.equal(forwarded, 0);
  assert.deepEqual(await relay(validSender, forward), { ok: true, value: 'done' });
  assert.equal(forwarded, 1);
});

test('reply actions accept only bounded plain text and HTTP or HTTPS links', async () => {
  const handlers = handler(async () => ({}));
  for (const url of ['file:///tmp/example', 'javascript:alert(1)', 'https://user:pass@example.com/']) {
    const result = await receive(handlers, 'openReplyLink', { url });
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
  for (const args of [{ code: 1 }, { code: 'x'.repeat(agentLimits.copy + 1) }, { code: 'test', html: '<b>test</b>' }]) {
    const result = await receive(handlers, 'copyReplyCode', args);
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
  handlers.openReplyLink = async () => null;
  handlers.copyReplyCode = async () => null;
  assert.deepEqual(await receive(handlers, 'openReplyLink', { url: 'https://example.com/' }), { ok: true, value: null });
  assert.deepEqual(await receive(handlers, 'copyReplyCode', { code: 'const x = 1;\n' }), { ok: true, value: null });
  // All a terminal holds is copied at once, whatever the script it is in.
  assert.deepEqual(await receive(handlers, 'copyReplyCode', { code: '語'.repeat(agentLimits.copy) }), { ok: true, value: null });
});

test('conversation search IPC accepts a bounded query with no additional fields', async () => {
  const handlers = handler(async () => ({}));
  for (const args of [{ query: ' ' }, { query: 'x'.repeat(161) }, { query: 'release', database: '/tmp/other' }]) {
    const result = await receive(handlers, 'searchConversations', args);
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
  handlers.searchConversations = async ({ query }) => {
    assert.equal(query, 'release');
    return [];
  };
  assert.deepEqual(await receive(handlers, 'searchConversations', { query: ' release ' }), { ok: true, value: [] });
});

test('agent IPC validates scenarios, prompt size and approval identity', async () => {
  const handlers = handler(async () => ({}));
  handlers.sendAgentPrompt = async () => assert.fail('Unexpected execution');
  handlers.answerAgentApproval = async () => assert.fail('Unexpected execution');
  const sessionId = randomUUID();
  for (const args of [
    { sessionId, prompt: 'hi', scenario: 'unknown' },
    { sessionId, prompt: 'hello', scenario: 'reply', planMode: 'plan' },
    { sessionId, prompt: 'a'.repeat(agentLimits.prompt + 1), scenario: 'reply' },
    { sessionId, prompt: '   ', scenario: 'reply' },
  ]) {
    const reply = await receive(handlers, 'sendAgentPrompt', args);
    assert.ok(!reply.ok);
    assert.equal(reply.error.code, 'INVALID_REQUEST');
  }
  const reply = await receive(handlers, 'answerAgentApproval', { sessionId, approve: true });
  assert.ok(!reply.ok);
  assert.equal(reply.error.code, 'INVALID_REQUEST');
});

test('project and scoped session IPC accepts IDs rather than renderer-supplied folders', async () => {
  const handlers = handler(async () => ({}));
  handlers.pickProjectFolders = async () => assert.fail('Unexpected folder request');
  handlers.createAgentSession = async () => assert.fail('Unexpected session creation');
  const folderId = randomUUID();
  for (const result of [
    await receive(handlers, 'addProject', { path: '/unregistered' }),
    await receive(handlers, 'addProject', { name: 'Project', folderIds: ['/unregistered'] }),
    await receive(handlers, 'addProject', { name: '   ', folderIds: [folderId] }),
    await receive(handlers, 'addProject', { name: 'Project', folderIds: [folderId, folderId] }),
    await receive(handlers, 'addProject', { name: 'Project', folderIds: [] }),
    await receive(handlers, 'pickProjectFolders', { retainedIds: ['/unregistered'] }),
    await receive(handlers, 'createAgentSession', { provider: 'claude', firstPrompt: 'hello', planMode: true }),
    await receive(handlers, 'createAgentSession', { provider: 'grok', projectId: '/unregistered' }),
    await receive(handlers, 'createAgentSession', { provider: 'grok', cwd: '/unregistered' }),
    await receive(handlers, 'createAgentSession', { provider: 'grok', folderId }),
    await receive(handlers, 'createAgentSession', { provider: 'mock', firstPrompt: 'hello', modelId: 'fast' }),
    await receive(handlers, 'createAgentSession', { provider: 'mock', firstPrompt: 'hello', modelSettings: { effort: 'high' } }),
    await receive(handlers, 'steerAgentTurn', { sessionId: randomUUID(), turnId: randomUUID(), prompt: '  ' }),
    await receive(handlers, 'steerAgentTurn', { sessionId: randomUUID(), prompt: 'missing turn' }),
    await receive(handlers, 'stopAgentWork', { sessionId: randomUUID(), workId: 'raw-provider-id' }),
    await receive(handlers, 'stopAgentWork', { sessionId: randomUUID(), workId: randomUUID(), pid: 42 }),
    await receive(handlers, 'setAgentModel', { sessionId: randomUUID(), modelId: 'fast', modelSettings: { configId: 'mode', effort: 'high' } }),
    await receive(handlers, 'setAgentModel', { sessionId: randomUUID(), modelId: 'fast', modelSettings: { contextLength: 200_000 } }),
    await receive(handlers, 'previewAgentModel', { provider: 'mock', requestId: randomUUID() }),
    await receive(handlers, 'previewAgentModel', { provider: 'grok', requestId: randomUUID(), scope: { kind: 'project', projectId: '/unregistered' } }),
    await receive(handlers, 'previewAgentModel', { provider: 'grok', requestId: randomUUID(), executable: '/override' }),
    await receive(handlers, 'listAgentModels', { provider: 'grok', requestId: randomUUID(), executable: '/override' }),
    await receive(handlers, 'cachedAgentModels', { projectId: '/unregistered' }),
    await receive(handlers, 'cachedAgentModels', { executable: '/override' }),
    await receive(handlers, 'listAgentModels', { provider: 'claude', requestId: randomUUID(), cwd: '/unregistered' }),
    await receive(handlers, 'listAgentModels', { provider: 'mock', requestId: randomUUID() }),
    await receive(handlers, 'listAgentCommands', { provider: 'claude', requestId: randomUUID(), cwd: '/unregistered' }),
    await receive(handlers, 'listAgentModels', { provider: 'claude', requestId: randomUUID(), projectId: '/unregistered' }),
    await receive(handlers, 'switchAgent', { sessionId: randomUUID(), provider: 'codex', cwd: '/unregistered' }),
    await receive(handlers, 'forkAgentSession', { requestId: randomUUID(), sessionId: randomUUID(), turnId: randomUUID(), lastTurnId: 'remote' }),
    await receive(handlers, 'forkAgentSession', { requestId: randomUUID(), sessionId: randomUUID(), turnId: 'invalid' }),
    await receive(handlers, 'resumeAgentSession', { sessionId: randomUUID(), providerSessionId: 'external-session' }),
    await receive(handlers, 'sendAgentPrompt', {
      sessionId: randomUUID(), prompt: 'Continue', scenario: 'reply', fromTranscript: true, transcript: ['renderer-supplied history'],
    }),
    await receive(handlers, 'sendAgentPrompt', { sessionId: randomUUID(), prompt: 'Continue', scenario: 'reply', includeConversation: true }),
    await receive(handlers, 'sendAgentPrompt', {
      sessionId: randomUUID(), prompt: 'Continue', scenario: 'reply', includeConversation: true, fromTranscript: true, requestId: randomUUID(),
    }),
    await receive(handlers, 'switchAgent', { sessionId: randomUUID(), provider: 'mock', modelId: 'fast' }),
  ]) {
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
});

test('skill IPC accepts only project and folder IDs with a single skill name', async () => {
  const handlers = handler(async () => ({}));
  const args = { projectId: randomUUID(), requestId: randomUUID(), folderId: randomUUID(), name: 'release-notes' };
  for (const input of [
    { ...args, projectId: '/private/project' }, { ...args, folderId: '/private/project' }, { ...args, path: '/private/file' },
    { ...args, name: '../other' }, { ...args, name: 'other/SKILL.md' }, { ...args, name: 'other\\secret' },
  ]) {
    assert.deepEqual(await receive(handlers, 'readProjectSkill', input), {
      ok: false, error: { code: 'INVALID_REQUEST', message: 'Invalid workbench request' },
    });
  }
  assert.deepEqual(await receive(handlers, 'listProjectSkills', { projectId: args.projectId, requestId: args.requestId }), {
    ok: true, value: { skills: [], limited: false },
  });
  assert.deepEqual(await receive(handlers, 'readProjectSkill', args), { ok: true, value: 'Skill instructions' });
});

test('IPC rejects unexpected, invalid, deep and oversized payloads before dispatch', async () => {
  const handlers = handler(async () => assert.fail('Unexpected execution'));
  let deep: unknown = '';
  for (let index = 0; index < 40; index++) deep = [deep];
  const typing = (note: unknown) => ({ ...press, request: { ...press.request, values: { note } } });
  for (const args of [undefined, { ...press, extra: true }, { ...press, requestId: 'invalid' }, { ...press, folder: '/' },
    typing(deep), typing('a'.repeat(200_000)), typing(new Date())]) {
    const result = await receive(handlers, 'runPullRequestAction', args);
    assert.ok(!result.ok);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
});

test('IPC dispatch preserves validated arguments and structured errors', async () => {
  const handlers = handler(async (args) => {
    assert.deepEqual(args, press);
    return { message: 'Sent' };
  });
  assert.deepEqual(await receive(handlers, 'runPullRequestAction', press), { ok: true, value: { message: 'Sent' } });
  handlers.runPullRequestAction = async () => { throw new YokaiError('INVALID_INPUT', 'Schema mismatch'); };
  assert.deepEqual(await receive(handlers, 'runPullRequestAction', press), {
    ok: false, error: { code: 'INVALID_INPUT', message: 'Schema mismatch' },
  });
});

test('IPC accepts hash navigation within the trusted workbench document', async () => {
  assert.equal(fromWorkbench({ ...validSender, url: workbenchUrl + '#/settings' }), true);
  assert.ok((await receive(handler(async () => ({})), 'agentSnapshot', undefined)).ok);
});

test('settings IPC rejects renderer-supplied executable paths and invalid local settings', async () => {
  const handlers = handler(async () => ({}));
  for (const reply of [
    await receive(handlers, 'pickAgentExecutable', { provider: 'grok', path: '/tmp/executable' }),
    await receive(handlers, 'resetAgentExecutable', { provider: 'ollama' }),
    await receive(handlers, 'setExternalProviderEnabled', { provider: 'ollama', enabled: false }),
    await receive(handlers, 'setExternalProviderEnabled', { provider: 'grok', enabled: 'false' }),
    await receive(handlers, 'setExternalProviderEnabled', { provider: 'grok', enabled: false, path: '/tmp/executable' }),
    await receive(handlers, 'saveLocalProvider', { provider: 'ollama', host: 'example.com', port: 9867 }),
    await receive(handlers, 'saveLocalProvider', { provider: 'lmstudio', port: 65536 }),
    await receive(handlers, 'saveLocalProvider', { provider: 'lmstudio', enabled: 'false' }),
    await receive(handlers, 'saveLocalProvider', { provider: 'ollama', model: 'invalid model' }),
    await receive(handlers, 'saveLocalProvider', { provider: 'ollama' }),
  ]) {
    assert.ok(!reply.ok);
    assert.equal(reply.error.code, 'INVALID_REQUEST');
  }
});

test('setup IPC accepts a known provider alone', async () => {
  const handlers = handler(async () => ({}));
  for (const reply of [
    await receive(handlers, 'installProvider', { provider: 'codex', command: 'rm -rf /' }),
    await receive(handlers, 'installProvider', { provider: 'left-pad' }),
    await receive(handlers, 'installProvider', { provider: 'ollama' }),
    await receive(handlers, 'signInProvider', { provider: 'codex', args: ['--with-api-key'] }),
    await receive(handlers, 'updateProviders', { providers: [] }),
    await receive(handlers, 'updateProviders', { providers: ['ollama'] }),
    await receive(handlers, 'copyInstallCommand', { provider: 'codex', text: 'anything' }),
    await receive(handlers, 'openDownloadPage', { provider: 'ollama', url: 'https://example.invalid/' }),
  ]) {
    assert.ok(!reply.ok);
    assert.equal(reply.error.code, 'INVALID_REQUEST');
  }
});

test('thread deletion IPC accepts a thread ID alone', async () => {
  const handlers = handler(async () => ({}));
  const received: unknown[] = [];
  handlers.deleteAgentSession = async (args) => { received.push(args); return null; };
  const sessionId = randomUUID();
  for (const args of [{}, { sessionId: 'first' }, { sessionId, path: '/tmp' }]) {
    const reply = await receive(handlers, 'deleteAgentSession', args);
    assert.ok(!reply.ok);
    assert.equal(reply.error.code, 'INVALID_REQUEST');
  }
  assert.ok((await receive(handlers, 'deleteAgentSession', { sessionId })).ok);
  assert.deepEqual(received, [{ sessionId }]);
});

test('terminal operations take only a thread, a slot and bounded values', async () => {
  const handlers = handler(async () => assert.fail('Unexpected tool'));
  const at = { sessionId: randomUUID(), slot: 'terminal' };
  const open = { ...at, cols: 80, rows: 24 };
  for (const [action, args] of [
    ['openTerminal', { ...open, cwd: '/' }], ['openTerminal', { ...open, slot: 'terminal-9' }], ['openTerminal', { ...open, cols: 100_000 }],
    ['openTerminal', { ...open, sessionId: '../x' }], ['writeTerminal', { ...at, data: 'x'.repeat(16 * 1024 + 1) }],
    ['resizeTerminal', { ...open, rows: 0 }], ['closeTerminal', { ...at, signal: 'SIGKILL' }],
  ] as const) {
    const result = await receive(handlers, action, args);
    assert.equal(result.ok ? 'ok' : result.error.code, 'INVALID_REQUEST', `${action} ${Object.keys(args).join()}`);
  }
  assert.equal(fromWorkbench({ ...validSender, isMainFrame: false }), false);
});

test('only a message may be large, and only with attachments of the right shape', async () => {
  const handlers = handler(async () => assert.fail('Unexpected execution'));
  handlers.sendAgentPrompt = async () => null;
  const send = (attachments: unknown, extra = {}) =>
    receive(handlers, 'sendAgentPrompt', { sessionId: randomUUID(), prompt: '', scenario: 'reply', attachments, ...extra });
  const image = (data: string) => ({ kind: 'image', name: 'a.png', mimeType: 'image/png', data });
  assert.ok((await send([image('A'.repeat(1024 * 1024))])).ok);
  assert.ok((await send([{ kind: 'text', name: 'a.md', text: 'x' }])).ok);
  for (const bad of [
    [], [image('not base64!')], [image('A'.repeat(4 * 1024 * 1024))], [{ ...image('AAAA'), mimeType: 'image/svg+xml' }],
    Array.from({ length: 9 }, () => image('AAAA')), Array.from({ length: 4 }, () => image('A'.repeat(3 * 1024 * 1024))),
    [{ kind: 'text', name: 'a.md', text: 'x'.repeat(256 * 1024 + 1) }], [{ ...image('AAAA'), thumbnail: 'https://example.com/a.png' }],
  ]) assert.equal((await send(bad)).ok, false);
  handlers.switchAgent = async () => assert.fail('Unexpected execution');
  assert.equal((await receive(handlers, 'switchAgent', { sessionId: randomUUID(), provider: 'mock', pad: 'x'.repeat(70_000) })).ok, false);
});
